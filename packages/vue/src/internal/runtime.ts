import type { ConvexClientOptions } from 'convex/browser'
import type { FunctionReference } from 'convex/server'
import type { InjectionKey, Ref, ShallowRef } from 'vue'
import type { ConvexHydrationAdapter, Settled } from './hydration'
import type { SubscriptionRegistry } from './registry'
import { ConvexClient, ConvexHttpClient } from 'convex/browser'
import { shallowReadonly, shallowRef } from 'vue'
import { errors, warnings } from './diagnostics'
import { decodeHydrated, encodeSettled } from './hydration'
import { createSubscriptionRegistry } from './registry'

export interface ConvexServerAuth {
  /** Returns the JWT for the current request. Called at most once per app instance. */
  getToken: () => Promise<string | null | undefined>
}

export interface ConvexVueOptions {
  url?: string
  clientOptions?: ConvexClientOptions
  /** Run awaited queries during SSR over HTTP. Defaults to `true`. */
  server?: boolean
  /** Transfers SSR query results to the client. Without it the client starts empty. */
  hydration?: ConvexHydrationAdapter
  /** Authenticates SSR queries. Only used on the server; the token is never serialized. */
  serverAuth?: ConvexServerAuth
  /** Auth state known before the client connects (e.g. from SSR), so auth-gated UI renders and hydrates without flipping. */
  initialAuth?: { isAuthenticated: boolean }
  /**
   * Milliseconds to keep a query subscribed after its last consumer unmounts, so a consumer that
   * mounts again in that window (e.g. after navigating back) renders the cached result at once.
   * Held queries keep running on the server. Client only. Defaults to `false`.
   */
  keepAlive?: number | false
}

export interface ResolvedConvexVueOptions extends ConvexVueOptions {
  server: boolean
}

export type ConvexControllerStatus = 'connected' | 'disconnected'

export interface ConvexControllerConnectOptions extends Omit<ConvexVueOptions, 'url'> {
  url: string
}

export interface ConvexVueController {
  options: Readonly<Ref<ResolvedConvexVueOptions>>
  status: Readonly<Ref<ConvexControllerStatus>>
  connect: (options: ConvexControllerConnectOptions) => void
  reconfigure: (options: Partial<ConvexControllerConnectOptions>) => void
  disconnect: () => void
  getClient: () => ConvexClient | undefined
  getHttpClient: () => ConvexHttpClient | undefined
}

export interface ConvexAuthState {
  isLoading: boolean
  isAuthenticated: boolean
}

export const DISCONNECTED_AUTH_STATE: ConvexAuthState = {
  isAuthenticated: false,
  isLoading: false,
}

export interface ConvexRuntimeContext {
  controller: ConvexVueController
  isServer: boolean
  optionsRef: ShallowRef<ResolvedConvexVueOptions>
  statusRef: ShallowRef<ConvexControllerStatus>
  clientRef: ShallowRef<ConvexClient | undefined>
  authStateRef: ShallowRef<ConvexAuthState>
  /** Auth state the server rendered with, if known. */
  initialAuth: ConvexAuthState | undefined
  /** Created on first use, so browsers that never need HTTP don't pay for it. */
  getHttpClient: () => ConvexHttpClient | undefined
  /** Server only: runs a query once per app instance and records it for hydration. */
  fetchServerQuery: (key: string, query: FunctionReference<'query'>, args: Record<string, unknown>, anonymous: boolean) => Promise<Settled | undefined>
  /** Client only: returns the SSR result for `key` while the app is hydrating. */
  readHydrated: (key: string) => Settled | undefined
  /** Every open query subscription, for keep-alive and DevTools. */
  registry: SubscriptionRegistry
  /** Replaces a client whose SDK cache can replay retained results even after unsubscribe. */
  resetRetainedClient: () => boolean
  runCommand: <T>(command: (client: ConvexClient) => Promise<T>) => Promise<T>
}

export const CONVEX_VUE_KEY: InjectionKey<ConvexRuntimeContext> = Symbol('vue-convex')

type ConnectableOptions = ResolvedConvexVueOptions & { url: string }

function resolveOptions<Options extends ConvexVueOptions>(options: Options): Options & { server: boolean } {
  return { ...options, server: options.server ?? true }
}

function hasUrl(options: ResolvedConvexVueOptions): options is ConnectableOptions {
  return !!options.url
}

function createHttpClient(options: ConnectableOptions): ConvexHttpClient {
  return new ConvexHttpClient(options.url, {
    logger: options.clientOptions?.logger,
    skipConvexDeploymentUrlCheck: options.clientOptions?.skipConvexDeploymentUrlCheck,
  })
}

function requireUrl(options: ResolvedConvexVueOptions): ConnectableOptions {
  if (!hasUrl(options))
    throw errors.VUE_CONVEX_R0005()
  return options
}

export function createConvexRuntimeContext(initialOptions: ConvexVueOptions = {}): ConvexRuntimeContext {
  const isServer = typeof window === 'undefined'
  const optionsRef = shallowRef<ResolvedConvexVueOptions>(resolveOptions(initialOptions))
  const statusRef = shallowRef<ConvexControllerStatus>('disconnected')
  const clientRef = shallowRef<ConvexClient>()
  const initialAuth = initialOptions.initialAuth
    ? { isLoading: false, isAuthenticated: initialOptions.initialAuth.isAuthenticated }
    : undefined
  const authStateRef = shallowRef<ConvexAuthState>(initialAuth ?? { ...DISCONNECTED_AUTH_STATE })

  let httpClient: ConvexHttpClient | undefined
  let authedHttpClient: Promise<ConvexHttpClient> | undefined
  let canReadHydrated = true
  const serverQueries = new Map<string, Promise<Settled | undefined>>()
  const pendingCommands = new WeakMap<ConvexClient, Set<(error: Error) => void>>()

  async function runCommand<T>(command: (client: ConvexClient) => Promise<T>): Promise<T> {
    const client = clientRef.value
    if (!client)
      throw errors.VUE_CONVEX_R0003()

    let pending = pendingCommands.get(client)
    if (!pending) {
      pending = new Set()
      pendingCommands.set(client, pending)
    }

    let rejectOnRetirement: ((error: Error) => void) | undefined
    try {
      return await new Promise<T>((resolve, reject) => {
        rejectOnRetirement = reject
        pending.add(reject)
        Promise.resolve(command(client)).then(resolve, reject)
      })
    }
    finally {
      if (rejectOnRetirement)
        pending.delete(rejectOnRetirement)
    }
  }

  const getHttpClient = (): ConvexHttpClient | undefined => {
    const options = optionsRef.value
    if (!httpClient && hasUrl(options))
      httpClient = createHttpClient(options)
    return httpClient
  }

  // Resolve the request token once and keep it on a dedicated client, so the
  // anonymous client stays anonymous for `auth: 'none'` queries.
  const getServerHttpClient = async (anonymous: boolean): Promise<ConvexHttpClient | undefined> => {
    const options = optionsRef.value
    const anonymousClient = getHttpClient()
    if (anonymous || !options.serverAuth || !anonymousClient || !hasUrl(options))
      return anonymousClient

    authedHttpClient ??= options.serverAuth.getToken()
      .catch((error) => {
        warnings.VUE_CONVEX_R0009({ cause: error })
        return null
      })
      .then((token) => {
        if (!token)
          return anonymousClient
        const client = createHttpClient(options)
        client.setAuth(token)
        return client
      })
    return await authedHttpClient
  }

  const fetchServerQuery: ConvexRuntimeContext['fetchServerQuery'] = (key, query, args, anonymous) => {
    const dedupeKey = `${anonymous ? 'anon' : 'auth'}|${key}`
    let promise = serverQueries.get(dedupeKey)
    if (!promise) {
      promise = (async () => {
        const client = await getServerHttpClient(anonymous)
        if (!client)
          return undefined
        const settled: Settled = await client.query(query, args).then(
          value => ({ value }),
          error => ({ error: error instanceof Error ? error : new Error(String(error)) }),
        )
        optionsRef.value.hydration?.set(key, encodeSettled(settled))
        return settled
      })()
      serverQueries.set(dedupeKey, promise)
    }
    return promise
  }

  const readHydrated: ConvexRuntimeContext['readHydrated'] = (key) => {
    const hydration = optionsRef.value.hydration
    if (isServer || !canReadHydrated || !hydration?.isHydrating())
      return undefined
    const entry = hydration.get(key)
    return entry ? decodeHydrated(entry) : undefined
  }

  const registry = createSubscriptionRegistry(() => clientRef.value)

  const retireClient = (replacement?: ConvexClient): void => {
    const client = clientRef.value
    if (client)
      canReadHydrated = false
    registry.flushHeld()
    if (client) {
      const pending = pendingCommands.get(client)
      if (pending?.size) {
        const error = new Error('Convex client was closed before the command completed; it may already have executed')
        for (const reject of pending)
          reject(error)
        pendingCommands.delete(client)
      }
    }
    clientRef.value = replacement
    void client?.close()
  }

  const resetRetainedClient = (): boolean => {
    const client = clientRef.value
    const options = optionsRef.value
    if (!client || !registry.hasRetainableQueries(client) || !hasUrl(options))
      return false

    retireClient(new ConvexClient(options.url, options.clientOptions))
    return true
  }

  const applyConnectedOptions = (nextOptions: ConnectableOptions): void => {
    retireClient()
    optionsRef.value = nextOptions
    httpClient = undefined
    authedHttpClient = undefined
    serverQueries.clear()
    clientRef.value = isServer ? undefined : new ConvexClient(nextOptions.url, nextOptions.clientOptions)
    statusRef.value = 'connected'
  }

  const controller: ConvexVueController = {
    options: shallowReadonly(optionsRef),
    status: shallowReadonly(statusRef),
    connect(options) {
      applyConnectedOptions(resolveOptions({ ...optionsRef.value, ...options }))
    },
    reconfigure(options) {
      applyConnectedOptions(requireUrl(resolveOptions({ ...optionsRef.value, ...options })))
    },
    disconnect() {
      retireClient()
      optionsRef.value = { ...optionsRef.value, url: undefined }
      httpClient = undefined
      authedHttpClient = undefined
      authStateRef.value = { ...DISCONNECTED_AUTH_STATE }
      statusRef.value = 'disconnected'
    },
    getClient: () => clientRef.value,
    getHttpClient,
  }

  const startOptions = optionsRef.value
  if (hasUrl(startOptions))
    applyConnectedOptions(startOptions)

  return {
    controller,
    isServer,
    optionsRef,
    statusRef,
    clientRef,
    authStateRef,
    initialAuth,
    getHttpClient,
    fetchServerQuery,
    readHydrated,
    registry,
    resetRetainedClient,
    runCommand,
  }
}
