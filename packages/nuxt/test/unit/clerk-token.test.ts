import { describe, expect, it, vi } from 'vitest'
import { createClerkTokenFetcher } from '../../src/runtime/clerk/token'

function setup(options: { aud?: string, getToken?: (...args: any[]) => Promise<string | null> } = {}) {
  let resolveLoaded!: () => void
  const loaded = new Promise<void>((resolve) => {
    resolveLoaded = resolve
  })
  const getToken = vi.fn(options.getToken ?? (async () => 'clerk-jwt'))
  const fetchToken = createClerkTokenFetcher({
    template: 'convex',
    whenLoaded: () => loaded,
    getToken: () => getToken,
    getSessionClaims: () => options.aud ? { aud: options.aud } : null,
  })
  return { fetchToken, getToken, resolveLoaded }
}

describe('createClerkTokenFetcher', () => {
  it('waits for Clerk, then asks for the template token', async () => {
    const { fetchToken, getToken, resolveLoaded } = setup()
    const token = fetchToken({ forceRefreshToken: false })
    await Promise.resolve()
    expect(getToken).not.toHaveBeenCalled()

    resolveLoaded()
    expect(await token).toBe('clerk-jwt')
    expect(getToken).toHaveBeenCalledWith({ template: 'convex' })
  })

  it('skips Clerk\'s cache when Convex forces a refresh', async () => {
    const { fetchToken, getToken, resolveLoaded } = setup()
    resolveLoaded()
    await fetchToken({ forceRefreshToken: true })
    expect(getToken).toHaveBeenCalledWith({ template: 'convex', skipCache: true })
  })

  it('uses session tokens issued for Convex without a template', async () => {
    const { fetchToken, getToken, resolveLoaded } = setup({ aud: 'convex' })
    resolveLoaded()
    await fetchToken({ forceRefreshToken: true })
    expect(getToken).toHaveBeenCalledWith({ skipCache: true })
  })

  it('returns null when signed out or when Clerk throws', async () => {
    const signedOut = setup({ getToken: async () => null })
    signedOut.resolveLoaded()
    expect(await signedOut.fetchToken({ forceRefreshToken: false })).toBeNull()

    const failing = setup({ getToken: async () => {
      throw new Error('Not Found')
    } })
    failing.resolveLoaded()
    expect(await failing.fetchToken({ forceRefreshToken: false })).toBeNull()
  })
})
