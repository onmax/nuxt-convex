import type { AuthState, TokenStorage } from '@convex-dev/auth/browser'
import type { AuthSessionResponse, ClientView, ConvexAuthApi, SignInEnvelope } from '@convex-dev/auth/ssr'
import type { FunctionArgs, FunctionReference, FunctionReturnType } from 'convex/server'
import type { InjectionKey, ShallowRef } from 'vue'
import type { ConvexRuntimeContext } from './runtime'
import { AuthClient, defaultStorage } from '@convex-dev/auth/browser'
import { ConvexHttpClient } from 'convex/browser'
import { getFunctionName, makeFunctionReference } from 'convex/server'
import { shallowRef } from 'vue'
import { errors } from './diagnostics'
import { requireRealtimeClient } from './useConvexRuntimeContext'

/** A public mutation that mints a Convex Auth session, such as `signInWithEmailPassword`. */
export type SignInMutation = FunctionReference<'mutation', 'public'> & { _returnType: ClientView<SignInEnvelope> }

/** Routes on your server that keep the refresh token in an httpOnly cookie. */
export interface ConvexAuthSsrRoutes {
  /** The auth proxy, which runs sign-in mutations and moves the refresh token into the cookie. */
  signInRoute: string
  /** Rotates the session from the cookie and returns a new access token. */
  refreshRoute: string
  /** Revokes the session and clears the cookie. */
  signOutRoute: string
}

interface ConvexVueAuthBaseOptions {
  /** Where the access token (and in SPA mode the refresh token) is kept. Defaults to `localStorage`. */
  storage?: TokenStorage
  /** Namespace for the storage keys. Defaults to the Convex URL. */
  storageNamespace?: string
}

/** The browser holds the refresh token and rotates it through your Convex functions. */
export interface ConvexVueAuthSpaOptions extends ConvexVueAuthBaseOptions {
  /** `api.auth`: the functions `setupConvexAuth` exports from `convex/auth.ts`. */
  api: Pick<ConvexAuthApi, 'refreshSession' | 'signOut'> & Partial<Pick<ConvexAuthApi, 'isAuthenticated'>>
  ssr?: undefined
}

/** Your server holds the refresh token in an httpOnly cookie; the browser only sees access tokens. */
export interface ConvexVueAuthSsrOptions extends ConvexVueAuthBaseOptions {
  ssr: ConvexAuthSsrRoutes
  /** `isAuthenticated` signs the browser out as soon as the session is revoked. */
  api?: Partial<Pick<ConvexAuthApi, 'isAuthenticated'>>
}

export type ConvexVueAuthOptions = ConvexVueAuthSpaOptions | ConvexVueAuthSsrOptions

/** A provider's `startSignIn*` and `completeSignIn*` mutations, e.g. `{ providerName: 'github', ...api.github }`. */
export interface ConvexOauthProvider {
  providerName: string
  startSignIn: FunctionReference<'mutation', 'public', { redirectTo: string }, { redirect: string, state: string }>
  completeSignIn: FunctionReference<'mutation', 'public', { code: string, state: string }, ClientView<SignInEnvelope>>
}

export type ConvexOauthError
  = | { error: 'ACCESS_DENIED' }
    | { error: 'EXPIRED' }
    | { error: 'INVALID_FLOW' }
    | { error: 'OTHER_ERROR', cause: unknown }

interface SecretStorage {
  get: (key: string) => Promise<string | null | undefined>
  set: (key: string, value: string) => Promise<void>
  remove: (key: string) => Promise<void>
}

export interface ConvexAuthSession {
  client: AuthClient
  state: ShallowRef<AuthState>
  oauthError: ShallowRef<ConvexOauthError | null>
  signIn: <Mutation extends SignInMutation>(fn: Mutation, args: FunctionArgs<Mutation>) => Promise<FunctionReturnType<Mutation>>
  /** Runs a mutation that mints no session straight against Convex, bypassing the SSR proxy. */
  mutation: <Mutation extends FunctionReference<'mutation', 'public'>>(fn: Mutation, args: FunctionArgs<Mutation>) => Promise<FunctionReturnType<Mutation>>
  /** The token storage, namespaced like the session's keys. */
  secrets: SecretStorage
  /** Starts an OAuth flow and returns the provider URL to navigate to. */
  startOauth: (provider: ConvexOauthProvider, redirectTo: string) => Promise<URL>
  /** Loads the session, finishes an OAuth redirect, and starts cross-tab sync. Client only. */
  start: () => Promise<void>
  stop: () => void
}

export const CONVEX_AUTH_KEY: InjectionKey<ConvexAuthSession> = Symbol('vue-convex-auth')

// Convex Auth's OAuth callback parameters and saved-flow key, as its React bindings use them
const OAUTH_CODE_PARAM = 'convexAuthCode'
const OAUTH_ERROR_PARAM = 'convexAuthError'
const OAUTH_FLOW_KEY = '__convexAuthProvider_oauth_flow'

const OAUTH_ERRORS = new Map<string, ConvexOauthError>([
  ['access_denied', { error: 'ACCESS_DENIED' }],
  ['expired', { error: 'EXPIRED' }],
])

interface OauthFlow {
  state: string
  /** Name of the provider's `completeSignIn` mutation */
  completeSignIn: string
}

function parseOauthFlow(value: string): OauthFlow | null {
  const flow: unknown = JSON.parse(value)
  if (typeof flow !== 'object' || flow === null || !('state' in flow) || !('completeSignIn' in flow))
    return null
  const { state, completeSignIn } = flow
  return typeof state === 'string' && typeof completeSignIn === 'string' ? { state, completeSignIn } : null
}

/** Reads and strips the OAuth callback parameters from the page URL. */
function takeOauthCallback(): { code: string } | { error: string } | null {
  const url = new URL(window.location.href)
  const code = url.searchParams.get(OAUTH_CODE_PARAM)
  const error = url.searchParams.get(OAUTH_ERROR_PARAM)
  if (code === null && error === null)
    return null
  url.searchParams.delete(OAUTH_CODE_PARAM)
  url.searchParams.delete(OAUTH_ERROR_PARAM)
  window.history.replaceState(window.history.state, '', url.toString())
  return code !== null ? { code } : { error: error! }
}

async function postAuthRoute(route: string): Promise<AuthSessionResponse> {
  const response = await fetch(route, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
  // SAFETY: Convex Auth's SSR handlers always answer with `{ tokens }`; a body that isn't JSON means no session.
  return await response.json().catch(() => ({ tokens: null })) as AuthSessionResponse
}

export function createConvexAuthSession(context: ConvexRuntimeContext, options: ConvexVueAuthOptions): ConvexAuthSession {
  const ssr = options.ssr
  const storage = options.storage ?? defaultStorage()
  const storageNamespace = options.storageNamespace ?? context.optionsRef.value.url ?? 'convex'
  // Same key scheme as Convex Auth's NamespacedStorage, which `AuthClient` doesn't expose
  const secretKey = (key: string): string => `${key}_${storageNamespace.replace(/[^a-z0-9]/gi, '')}`
  const secrets: SecretStorage = {
    get: async key => await storage.getItem(secretKey(key)),
    set: async (key, value) => {
      await storage.setItem(secretKey(key), value)
    },
    remove: async (key) => {
      await storage.removeItem(secretKey(key))
    },
  }

  const requireHttpClient = (): ConvexHttpClient => {
    const client = context.getHttpClient()
    if (!client)
      throw errors.VUE_CONVEX_R0004()
    return client
  }

  const client = ssr
    ? new AuthClient({
        storage,
        storageNamespace,
        mode: 'ssr',
        authApi: {
          refreshSession: async () => (await postAuthRoute(ssr.refreshRoute)).tokens,
          signOut: async () => {
            await postAuthRoute(ssr.signOutRoute)
          },
        },
      })
    : new AuthClient({
        storage,
        storageNamespace,
        mode: 'spa',
        authApi: {
          refreshSession: refreshToken => requireHttpClient().mutation(options.api.refreshSession, { refreshToken }),
          signOut: async (refreshToken) => {
            await requireHttpClient().mutation(options.api.signOut, { refreshToken })
          },
        },
      })

  // Under SSR, sign-ins go through the auth proxy, which speaks Convex's HTTP protocol at `<signInRoute>?path=/api/mutation`
  let proxy: ConvexHttpClient | undefined
  const runSignIn = (fn: SignInMutation, args: Record<string, unknown>): Promise<ClientView<SignInEnvelope>> => {
    if (!ssr)
      return requireRealtimeClient(context.clientRef).mutation(fn, args)
    proxy ??= new ConvexHttpClient(`${ssr.signInRoute}?path=`, { skipConvexDeploymentUrlCheck: true })
    const token = client.getAccessToken()
    if (token)
      proxy.setAuth(token)
    else
      proxy.clearAuth()
    return proxy.mutation(fn, args)
  }

  const signIn: ConvexAuthSession['signIn'] = async (fn, args) => {
    const result = await runSignIn(fn, args)
    if (result.status === 'complete')
      await client.setSession(result.tokens)
    // SAFETY: `result` is what `fn` returned; `runSignIn` only widened it to the envelope.
    return result as FunctionReturnType<typeof fn>
  }

  const oauthError = shallowRef<ConvexOauthError | null>(null)
  const redeemOauth = async (code: string): Promise<void> => {
    try {
      const saved = await secrets.get(OAUTH_FLOW_KEY)
      await secrets.remove(OAUTH_FLOW_KEY)
      const flow = saved ? parseOauthFlow(saved) : null
      if (!flow) {
        oauthError.value = { error: 'INVALID_FLOW' }
        return
      }
      // SAFETY: `startOauth` saved the name of the provider's `completeSignIn`, a mutation that returns the sign-in envelope.
      const completeSignIn = makeFunctionReference<'mutation'>(flow.completeSignIn) as SignInMutation
      const result = await signIn(completeSignIn, { code, state: flow.state })
      if (result.status !== 'complete')
        oauthError.value = { error: 'EXPIRED' }
    }
    catch (cause) {
      oauthError.value = { error: 'OTHER_ERROR', cause }
    }
  }

  const state = shallowRef(client.getSnapshot())
  let unsubscribe: (() => void) | undefined

  return {
    client,
    state,
    oauthError,
    signIn,
    mutation: (fn, args) => requireRealtimeClient(context.clientRef).mutation(fn, args),
    secrets,
    async startOauth(provider, redirectTo) {
      oauthError.value = null
      const { redirect, state } = await requireRealtimeClient(context.clientRef).mutation(provider.startSignIn, { redirectTo })
      await secrets.set(OAUTH_FLOW_KEY, JSON.stringify({ state, completeSignIn: getFunctionName(provider.completeSignIn) }))
      return new URL(redirect)
    },
    async start() {
      unsubscribe ??= client.subscribe(() => {
        state.value = client.getSnapshot()
      })
      const callback = takeOauthCallback()
      if (callback && 'error' in callback) {
        void secrets.remove(OAUTH_FLOW_KEY)
        oauthError.value = OAUTH_ERRORS.get(callback.error) ?? { error: 'OTHER_ERROR', cause: callback.error }
      }
      // The server rendered a signed-in page but this browser has no access token yet: get one from the cookie.
      const restore = !!ssr && !!context.initialAuth?.isAuthenticated
      await client.withSignInPending(async () => {
        await client.init()
        if (callback && 'code' in callback)
          await redeemOauth(callback.code)
        else if (restore && client.getAccessToken() === null)
          await client.fetchAccessToken({ forceRefreshToken: true })
      })
    },
    stop() {
      unsubscribe?.()
      unsubscribe = undefined
      client.dispose()
    },
  }
}
