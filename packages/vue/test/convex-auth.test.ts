import type { ConvexVueAuthOptions } from '../src/auth'
import type { MockRealtimeClient } from './helpers/runtimeHarness'
import { InMemoryStorage } from '@convex-dev/auth/browser'
import { getFunctionName, makeFunctionReference } from 'convex/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, effectScope } from 'vue'
import {
  emitAuthState,
  getLastRealtimeClient,
  httpClients,
  httpMutation,
  resetClients,
} from './helpers/runtimeHarness'

// After the harness, so the sources load its `convex/browser` mock
const { useConvexController } = await import('../src/advanced')
const { convexVueAuth, useConvexAuthActions } = await import('../src/auth')
const { convexVue, useConvexAuth, useConvexQuery } = await import('../src/index')

const URL_ = 'https://test.convex.cloud'
const api = {
  refreshSession: makeFunctionReference<'mutation', { refreshToken: string }, any>('auth:refreshSession'),
  signOut: makeFunctionReference<'mutation', { refreshToken: string }, null>('auth:signOut'),
  isAuthenticated: makeFunctionReference<'query', Record<string, never>, boolean>('auth:isAuthenticated'),
  signInWithEmailPassword: makeFunctionReference<'mutation', { email: string, password: string }, any>('auth:signInWithEmailPassword'),
  sendEmailMagicLink: makeFunctionReference<'mutation', { email: string }, any>('auth:sendEmailMagicLink'),
  signInWithEmailMagicLink: makeFunctionReference<'mutation', { emailCode: string, browserSecret: string }, any>('auth:signInWithEmailMagicLink'),
  startSignInGithub: makeFunctionReference<'mutation', { redirectTo: string }, { redirect: string, state: string }>('auth:startSignInGithub'),
  completeSignInGithub: makeFunctionReference<'mutation', { code: string, state: string }, any>('auth:completeSignInGithub'),
}

const bundle = (n: number) => ({ accessToken: `jwt-${n}`, refreshToken: `refresh-${n}`, refreshTokenExpiresAt: 4_102_444_800_000, userId: 'user-1' })
const complete = (n: number) => ({ status: 'complete', tokens: bundle(n) })
const flush = () => new Promise(resolve => setTimeout(resolve, 0))
const namespaced = (key: string) => `${key}_httpstestconvexcloud`
const accessToken = (sub: string, iat: number) => `eyJhbGciOiJSUzI1NiJ9.${btoa(JSON.stringify({ sub, iat })).replace(/=+$/, '')}.signature`

function setup(options: Partial<ConvexVueAuthOptions> = {}, initialAuth?: { isAuthenticated: boolean }) {
  const storage = new InMemoryStorage()
  const app = createApp({ render: () => null })
  app.use(convexVue, { url: URL_, initialAuth, clientOptions: { expectAuth: initialAuth?.isAuthenticated } })
  // SAFETY: tests pick SPA or SSR mode through `options`.
  app.use(convexVueAuth, { api, storage, ...options } as ConvexVueAuthOptions)
  const client = getLastRealtimeClient()
  return {
    app,
    client,
    storage,
    auth: app.runWithContext(() => useConvexAuth()),
    actions: app.runWithContext(() => useConvexAuthActions()),
    /** The `fetchToken` Convex Auth handed to the realtime client. */
    fetchToken: (forceRefreshToken = false): Promise<string | null> => client.setAuth.mock.lastCall![0]({ forceRefreshToken }),
  }
}

function confirm(client: MockRealtimeClient, isAuthenticated = true) {
  emitAuthState(client, isAuthenticated)
}

describe('convexVueAuth', () => {
  beforeEach(() => {
    resetClients()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('reports loading until the stored session is read, then signed out', async () => {
    const { auth, client } = setup()
    expect(auth.isLoading.value).toBe(true)

    await flush()

    expect(auth.isLoading.value).toBe(false)
    expect(auth.isAuthenticated.value).toBe(false)
    expect(client.setAuth).not.toHaveBeenCalled()
  })

  it('signs in with a sign-in mutation and authenticates the client with the minted token', async () => {
    const { actions, auth, client, fetchToken, storage } = setup()
    await flush()
    client.mutation.mockResolvedValueOnce(complete(1))

    const result = await actions.signIn(api.signInWithEmailPassword, { email: 'a@b.c', password: 'secret' })

    expect(result).toEqual(complete(1))
    expect(client.mutation).toHaveBeenCalledWith(api.signInWithEmailPassword, { email: 'a@b.c', password: 'secret' })
    expect(storage.getItem(namespaced('__convexAuthJWT'))).toBe('jwt-1')
    expect(storage.getItem(namespaced('__convexAuthRefreshToken'))).toBe('refresh-1')
    expect(auth.isLoading.value).toBe(true)
    await expect(fetchToken()).resolves.toBe('jwt-1')

    confirm(client)
    expect(auth.isLoading.value).toBe(false)
    expect(auth.isAuthenticated.value).toBe(true)
  })

  it('returns sign-in errors without creating a session', async () => {
    const { actions, auth, client } = setup()
    await flush()
    const failure = { status: 'error', userError: { error: 'INVALID_CREDENTIALS' } }
    client.mutation.mockResolvedValueOnce(failure)

    await expect(actions.signIn(api.signInWithEmailPassword, { email: 'a@b.c', password: 'bad' })).resolves.toEqual(failure)
    expect(client.setAuth).not.toHaveBeenCalled()
    expect(auth.isAuthenticated.value).toBe(false)
  })

  it('rejects pending sign-in when the realtime client is retired and ignores a late session', async () => {
    const { actions, app, client, storage } = setup()
    await flush()
    const { promise, resolve } = Promise.withResolvers<ReturnType<typeof complete>>()
    client.mutation.mockReturnValueOnce(promise)

    const signIn = actions.signIn(api.signInWithEmailPassword, { email: 'a@b.c', password: 'secret' })
    expect(client.mutation).toHaveBeenCalledOnce()
    const rejected = expect(signIn).rejects.toThrow('Convex client was closed before the command completed')
    app.runWithContext(() => useConvexController()).disconnect()
    await rejected

    resolve(complete(1))
    await flush()
    expect(storage.getItem(namespaced('__convexAuthJWT'))).toBeNull()
  })

  it('restores a stored session on load', async () => {
    const storage = new InMemoryStorage()
    storage.setItem(namespaced('__convexAuthJWT'), 'jwt-stored')
    storage.setItem(namespaced('__convexAuthRefreshToken'), 'refresh-stored')
    const { client, fetchToken } = setup({ storage })
    await flush()

    expect(client.setAuth).toHaveBeenCalledTimes(1)
    await expect(fetchToken()).resolves.toBe('jwt-stored')
  })

  it('rotates the token after cached-token confirmation without restarting realtime auth', async () => {
    const { actions, auth, client, fetchToken, storage } = setup()
    await flush()
    const cachedToken = accessToken('session-1', 1)
    const freshToken = accessToken('session-1', 2)
    client.mutation.mockResolvedValueOnce({ status: 'complete', tokens: { ...bundle(1), accessToken: cachedToken } })
    await actions.signIn(api.signInWithEmailPassword, { email: 'a@b.c', password: 'secret' })
    httpMutation.mockResolvedValueOnce({ kind: 'rotated', tokens: { ...bundle(2), accessToken: freshToken } })

    await expect(fetchToken()).resolves.toBe(cachedToken)
    confirm(client)
    await expect(fetchToken(true)).resolves.toBe(freshToken)

    expect(httpMutation).toHaveBeenCalledWith(api.refreshSession, { refreshToken: 'refresh-1' }, expect.anything())
    expect(storage.getItem(namespaced('__convexAuthRefreshToken'))).toBe('refresh-2')
    expect(client.setAuth).toHaveBeenCalledTimes(1)
    expect(auth.isLoading.value).toBe(false)
    expect(auth.isAuthenticated.value).toBe(true)
  })

  it('rebinds for a replacement session, including one adopted from another tab', async () => {
    const { actions, app, client, fetchToken } = setup({ storage: window.localStorage })
    app.mount(document.createElement('div'))
    try {
      await flush()
      for (const sequence of [1, 2]) {
        const token = accessToken(`session-${sequence}`, sequence)
        client.mutation.mockResolvedValueOnce({ status: 'complete', tokens: { ...bundle(sequence), accessToken: token } })
        await actions.signIn(api.signInWithEmailPassword, { email: 'a@b.c', password: 'secret' })
        expect(client.setAuth).toHaveBeenCalledTimes(sequence)
        await expect(fetchToken()).resolves.toBe(token)
        confirm(client)
      }

      for (const [subject, expectedBindings] of [['session-2', 2], ['session-3', 3]] as const) {
        const token = accessToken(subject, 3)
        window.dispatchEvent(new StorageEvent('storage', {
          key: namespaced('__convexAuthJWT'),
          newValue: token,
          storageArea: window.localStorage,
        }))
        expect(client.setAuth).toHaveBeenCalledTimes(expectedBindings)
        await expect(fetchToken()).resolves.toBe(token)
      }
    }
    finally {
      app.unmount()
      window.localStorage.clear()
    }
  })

  it('signs out when the refresh finds no session', async () => {
    const { actions, auth, client, fetchToken } = setup()
    await flush()
    client.mutation.mockResolvedValueOnce(complete(1))
    await actions.signIn(api.signInWithEmailPassword, { email: 'a@b.c', password: 'secret' })
    confirm(client)
    httpMutation.mockResolvedValueOnce({ kind: 'noSession' })

    await expect(fetchToken(true)).resolves.toBeNull()

    expect(auth.isAuthenticated.value).toBe(false)
    expect(client.client.clearAuth).toHaveBeenCalled()
  })

  it.each(['sign-out', 'session replacement'] as const)('discards held query results on %s', async (transition) => {
    const { actions, app, client } = setup()
    app.mount(document.createElement('div'))
    const page = effectScope()
    const nextPage = effectScope()
    const query = makeFunctionReference<'query', Record<string, never>, string>('test:privateResult')
    const signIn = async (sequence: number) => {
      const token = accessToken(`session-${sequence}`, sequence)
      client.mutation.mockResolvedValueOnce({ status: 'complete', tokens: { ...bundle(sequence), accessToken: token } })
      await actions.signIn(api.signInWithEmailPassword, { email: 'a@b.c', password: 'secret' })
    }

    try {
      await flush()
      await signIn(1)
      confirm(client)
      page.run(() => app.runWithContext(() => useConvexQuery(query, {}, { keepAlive: 1000 })))
      page.stop()
      expect(client.listeners.some(listener => listener.name === 'test:privateResult')).toBe(true)
      client.client.localQueryResult.mockReturnValue('previous session result')

      if (transition === 'sign-out')
        await actions.signOut()
      else
        await signIn(2)

      const replacement = getLastRealtimeClient()
      expect(replacement).not.toBe(client)
      expect(client.close).toHaveBeenCalledOnce()
      expect(client.listeners.some(listener => listener.name === 'test:privateResult')).toBe(false)
      const result = nextPage.run(() => app.runWithContext(() => useConvexQuery(query)))!
      expect(result.data.value).toBeUndefined()
      if (transition === 'session replacement')
        await expect(replacement.setAuth.mock.lastCall![0]({ forceRefreshToken: false })).resolves.toBe(accessToken('session-2', 2))
    }
    finally {
      page.stop()
      nextPage.stop()
      app.unmount()
    }
  })

  it('signs out: revokes the refresh token, clears storage and the client', async () => {
    const { actions, auth, client, storage } = setup()
    await flush()
    client.mutation.mockResolvedValueOnce(complete(1))
    await actions.signIn(api.signInWithEmailPassword, { email: 'a@b.c', password: 'secret' })
    confirm(client)

    await actions.signOut()

    expect(httpMutation).toHaveBeenCalledWith(api.signOut, { refreshToken: 'refresh-1' }, expect.anything())
    expect(storage.getItem(namespaced('__convexAuthJWT'))).toBeNull()
    expect(client.client.clearAuth).toHaveBeenCalled()
    expect(auth.isLoading.value).toBe(false)
    expect(auth.isAuthenticated.value).toBe(false)
  })

  it('signs out when the isAuthenticated query reports the session revoked', async () => {
    const { actions, auth, client } = setup()
    await flush()
    client.mutation.mockResolvedValueOnce(complete(1))
    await actions.signIn(api.signInWithEmailPassword, { email: 'a@b.c', password: 'secret' })
    confirm(client)
    await flush()

    const watcher = client.listeners.find(listener => listener.name === getFunctionName(api.isAuthenticated))!
    watcher.onResult(false)
    await flush()

    expect(httpMutation).toHaveBeenCalledWith(api.signOut, { refreshToken: 'refresh-1' }, expect.anything())
    expect(auth.isAuthenticated.value).toBe(false)
  })

  it('signs in with a magic link opened in the same browser', async () => {
    const { actions, client, storage } = setup()
    await flush()
    client.mutation.mockResolvedValueOnce({ success: true, browserSecret: 'browser-secret', sentTo: 'a@b.c' })

    await expect(actions.sendMagicLink(api.sendEmailMagicLink, { email: 'a@b.c' })).resolves.toEqual({ success: true })
    expect(storage.getItem(namespaced('__convexAuthEmailMagicLinkSecret'))).toBe('browser-secret')

    client.mutation.mockResolvedValueOnce(complete(1))
    await expect(actions.signInWithMagicLink(api.signInWithEmailMagicLink, { emailCode: 'code' })).resolves.toEqual(complete(1))
    expect(client.mutation).toHaveBeenLastCalledWith(api.signInWithEmailMagicLink, { emailCode: 'code', browserSecret: 'browser-secret' })
    expect(storage.getItem(namespaced('__convexAuthEmailMagicLinkSecret'))).toBeNull()
    expect(client.setAuth).toHaveBeenCalled()
  })

  it('refuses a magic link opened in another browser', async () => {
    const { actions, client } = setup()
    await flush()

    await expect(actions.signInWithMagicLink(api.signInWithEmailMagicLink, { emailCode: 'code' }))
      .resolves
      .toEqual({ status: 'error', userError: { error: 'MISSING_SECRET' } })
    expect(client.mutation).not.toHaveBeenCalled()
  })

  it('starts an OAuth sign-in and finishes it when the provider redirects back', async () => {
    const github = { providerName: 'github', startSignIn: api.startSignInGithub, completeSignIn: api.completeSignInGithub }
    const first = setup()
    await flush()
    first.client.mutation.mockResolvedValueOnce({ redirect: 'https://github.com/login/oauth/authorize?x=1', state: 'oauth-state' })
    const location = { href: 'https://app.test/login' }
    vi.stubGlobal('location', location)

    await first.actions.signInWithOauth(github)

    expect(first.client.mutation).toHaveBeenCalledWith(api.startSignInGithub, { redirectTo: 'https://app.test/login' })
    expect(location.href).toBe('https://github.com/login/oauth/authorize?x=1')

    // The provider redirects back to a fresh page load
    vi.unstubAllGlobals()
    window.history.replaceState(null, '', '/login?convexAuthCode=one-time&tab=1')
    const app = createApp({ render: () => null })
    app.use(convexVue, { url: URL_ })
    const client = getLastRealtimeClient()
    client.mutation.mockResolvedValueOnce(complete(1))
    app.use(convexVueAuth, { api, storage: first.storage })
    const auth = app.runWithContext(() => useConvexAuth())
    await flush()
    await flush()

    expect(client.mutation).toHaveBeenCalledWith(expect.anything(), { code: 'one-time', state: 'oauth-state' })
    expect(getFunctionName(client.mutation.mock.lastCall![0])).toBe('auth:completeSignInGithub')
    expect(window.location.search).toBe('?tab=1')
    confirm(client)
    expect(auth.isAuthenticated.value).toBe(true)
  })

  it('reports an OAuth error from the callback URL', async () => {
    window.history.replaceState(null, '', '/login?convexAuthError=access_denied')
    const { actions } = setup()
    await flush()

    expect(actions.oauthError.value).toEqual({ error: 'ACCESS_DENIED' })
    expect(window.location.search).toBe('')
  })

  it('throws VUE_CONVEX_R0010 without the plugin', () => {
    const app = createApp({ render: () => null })
    app.use(convexVue, { url: URL_ })
    expect(() => app.runWithContext(() => useConvexAuthActions())).toThrow('Convex Auth is not installed')
  })
})

describe('convexVueAuth with SSR routes', () => {
  const ssr = { signInRoute: '/api/auth/signin', refreshRoute: '/api/auth/refresh', signOutRoute: '/api/auth/signout' }

  beforeEach(() => {
    resetClients()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('signs in through the auth proxy and never stores a refresh token', async () => {
    const { actions, client, storage } = setup({ ssr })
    await flush()
    httpMutation.mockResolvedValueOnce({ status: 'complete', tokens: { accessToken: 'jwt-1', userId: 'user-1' } })

    await actions.signIn(api.signInWithEmailPassword, { email: 'a@b.c', password: 'secret' })

    const proxy = httpClients.find(http => http.url === '/api/auth/signin?path=')!
    expect(proxy.mutation).toHaveBeenCalledWith(api.signInWithEmailPassword, { email: 'a@b.c', password: 'secret' })
    expect(client.mutation).not.toHaveBeenCalled()
    expect(storage.getItem(namespaced('__convexAuthJWT'))).toBe('jwt-1')
    expect(storage.getItem(namespaced('__convexAuthRefreshToken'))).toBeNull()
  })

  it('refreshes and signs out through the cookie routes', async () => {
    const fetch = vi.fn(async () => Response.json({ tokens: { accessToken: 'jwt-2', userId: 'user-1' } }))
    vi.stubGlobal('fetch', fetch)
    const { actions, fetchToken } = setup({ ssr })
    await flush()
    httpMutation.mockResolvedValueOnce({ status: 'complete', tokens: { accessToken: 'jwt-1', userId: 'user-1' } })
    await actions.signIn(api.signInWithEmailPassword, { email: 'a@b.c', password: 'secret' })

    await expect(fetchToken(true)).resolves.toBe('jwt-2')
    expect(fetch).toHaveBeenLastCalledWith('/api/auth/refresh', expect.objectContaining({ method: 'POST' }))

    await actions.signOut()
    expect(fetch).toHaveBeenLastCalledWith('/api/auth/signout', expect.objectContaining({ method: 'POST' }))
  })

  it('keeps the server-rendered signed-in state and fetches the token from the cookie', async () => {
    const fetch = vi.fn(async () => Response.json({ tokens: { accessToken: 'jwt-cookie', userId: 'user-1' } }))
    vi.stubGlobal('fetch', fetch)
    const { auth, client, fetchToken } = setup({ ssr }, { isAuthenticated: true })

    expect(auth.isLoading.value).toBe(false)
    expect(auth.isAuthenticated.value).toBe(true)
    await flush()
    await flush()

    expect(fetch).toHaveBeenCalledWith('/api/auth/refresh', expect.objectContaining({ method: 'POST' }))
    await expect(fetchToken()).resolves.toBe('jwt-cookie')
    expect(auth.isAuthenticated.value).toBe(true)
    confirm(client)
    expect(auth.isAuthenticated.value).toBe(true)
  })

  it('lets an expectAuth client continue anonymously only after cookie restoration finds no session', async () => {
    const { promise, resolve } = Promise.withResolvers<Response>()
    const fetch = vi.fn(() => promise)
    vi.stubGlobal('fetch', fetch)
    const { auth, client, fetchToken } = setup({ ssr }, { isAuthenticated: true })

    await flush()
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(client.setAuth).not.toHaveBeenCalled()
    expect(auth.isAuthenticated.value).toBe(true)

    resolve(Response.json({ tokens: null }))
    await flush()

    expect(auth.isLoading.value).toBe(false)
    expect(auth.isAuthenticated.value).toBe(false)
    expect(client.setAuth).toHaveBeenCalledTimes(1)
    await expect(fetchToken()).resolves.toBeNull()
    await expect(fetchToken(true)).resolves.toBeNull()
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
