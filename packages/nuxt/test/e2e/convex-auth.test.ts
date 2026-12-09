import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { fakeAccessToken } from '../helpers/fake-convex-auth'
import { setupSubprocessE2E } from '../helpers/subprocess-e2e'

const rootDir = fileURLToPath(new URL('../fixtures/convex-auth', import.meta.url))

function text(html: string, id: string): string | undefined {
  return html.match(new RegExp(`id="${id}"[^>]*>([^<]*)<`))?.[1]?.trim()
}

describe('convex-auth provider', () => {
  const fixture = setupSubprocessE2E({
    rootDir,
    readyPath: '/portal/',
    env: serverUrl => ({ NUXT_APP_BASE_URL: '/portal/', NUXT_PUBLIC_CONVEX_URL: `${serverUrl}portal` }),
  })

  const post = (path: string, init: { body?: unknown, cookie?: string, origin?: string } = {}): Promise<Response> => fetch(fixture.url(`/portal${path}`), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'origin': init.origin ?? new URL(fixture.url('/')).origin,
      ...init.cookie && { cookie: init.cookie },
    },
    body: JSON.stringify(init.body ?? {}),
  })
  const signInCall = (password: string) => ({ path: 'auth:signInWithUsernamePassword', format: 'convex_encoded_json', args: [{ username: 'ada', password }] })

  it('signs in through the proxy and moves the refresh token into an httpOnly cookie', async () => {
    const response = await post('/api/auth/signin?path=/api/mutation', { body: signInCall('secret') })
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.value).toMatchObject({ status: 'complete', tokens: { userId: 'user-1' } })
    expect(JSON.stringify(body)).not.toContain('refresh-1')
    expect(response.headers.getSetCookie()).toContainEqual(expect.stringMatching(/^__convexAuthRefreshToken=refresh-1;.*HttpOnly/))
  })

  it('refuses functions it does not list and cross-site requests', async () => {
    expect((await post('/api/auth/signin?path=/api/mutation', { body: { ...signInCall('secret'), path: 'auth:signOut' } })).status).toBe(403)
    expect((await post('/api/auth/signin?path=/api/mutation', { body: signInCall('secret'), origin: 'https://evil.example' })).status).toBe(403)
  })

  it('accepts a configured public origin behind a proxy on all three routes', async () => {
    const origin = 'https://app.example.com'
    expect((await post('/api/auth/signin?path=/api/mutation', { body: signInCall('secret'), origin })).status).toBe(200)
    expect((await post('/api/auth/refresh', { cookie: '__convexAuthRefreshToken=refresh-1', origin })).status).toBe(200)
    expect((await post('/api/auth/signout', { cookie: '__convexAuthRefreshToken=refresh-2', origin })).status).toBe(200)
  })

  it('renders SSR as the signed-in user from the refresh cookie, without tokens in the HTML', async () => {
    const response = await fetch(fixture.url('/portal/'), { headers: { cookie: '__convexAuthRefreshToken=refresh-1' } })
    const html = await response.text()
    const cookies = response.headers.getSetCookie()
    const accessToken = cookies.find(cookie => cookie.startsWith('__convexAuthJWT='))?.split(';')[0]?.split('=')[1]

    expect(text(html, 'whoami')).toBe('user-1')
    expect(text(html, 'signed-in')).toBe('signed-in')
    expect(html).toContain('convex:auth')
    // The rotated session goes back as cookies, and neither token reaches the page
    expect(cookies).toContainEqual(expect.stringMatching(/^__convexAuthRefreshToken=refresh-2;.*HttpOnly/))
    expect(accessToken).toBeTruthy()
    expect(html).not.toContain(accessToken)
    expect(html).not.toContain('refresh-')
    expect(response.headers.get('cache-control')).toBe('private, no-cache')
  })

  it('uses a fresh access-token cookie as is', async () => {
    const token = fakeAccessToken('user-1')
    const response = await fetch(fixture.url('/portal/'), { headers: { cookie: `__convexAuthJWT=${token}` } })
    const html = await response.text()

    expect(text(html, 'whoami')).toBe('user-1')
    expect(html).not.toContain(token)
    expect(response.headers.getSetCookie()).toEqual([])
  })

  it('renders anonymously when an unexpired access cookie belongs to a revoked session', async () => {
    const token = fakeAccessToken('revoked-user')
    const response = await fetch(fixture.url('/portal/'), { headers: { cookie: `__convexAuthJWT=${token}` } })
    const html = await response.text()

    expect(text(html, 'whoami')).toBe('anonymous')
    expect(text(html, 'signed-out')).toBe('signed-out')
  })

  it('renders anonymously without a session', async () => {
    const response = await fetch(fixture.url('/portal/'), { headers: { cookie: '__convexAuthRefreshToken=revoked' } })
    const html = await response.text()

    expect(text(html, 'whoami')).toBe('anonymous')
    expect(text(html, 'signed-out')).toBe('signed-out')
    expect(response.headers.getSetCookie()).toContainEqual(expect.stringMatching(/^__convexAuthRefreshToken=;/))
  })

  it('gives the browser only the access token on refresh, and clears the cookies on sign-out', async () => {
    const refresh = await post('/api/auth/refresh', { cookie: '__convexAuthRefreshToken=refresh-1' })
    const { tokens } = await refresh.json()

    expect(tokens).toEqual({ accessToken: expect.any(String), userId: 'user-1' })
    expect(refresh.headers.getSetCookie()).toContainEqual(expect.stringMatching(/^__convexAuthRefreshToken=refresh-2;/))

    const signOut = await post('/api/auth/signout', { cookie: '__convexAuthRefreshToken=refresh-2' })
    expect(await signOut.json()).toEqual({ tokens: null })
    expect(signOut.headers.getSetCookie()).toContainEqual(expect.stringMatching(/^__convexAuthRefreshToken=;/))
  })
})
