import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { setupSubprocessE2E } from '../helpers/subprocess-e2e'

async function csp(url: string): Promise<string> {
  const res = await fetch(url)
  return res.headers.get('content-security-policy') ?? ''
}

describe('nuxt-convex with nuxt-security', () => {
  const fixture = setupSubprocessE2E({
    rootDir: fileURLToPath(new URL('../fixtures/security', import.meta.url)),
    env: () => ({ NUXT_PUBLIC_CONVEX_URL: 'https://runtime.convex.cloud' }),
  })

  it('adds the Convex origins and keeps the user sources', async () => {
    const policy = await csp(fixture.url('/'))
    expect(policy).toContain('connect-src \'self\' https://api.example.com https://runtime.convex.cloud wss://runtime.convex.cloud;')
    expect(policy).toContain('img-src \'self\' https://images.example.com https://runtime.convex.cloud;')
    expect(policy).not.toContain('test.convex.cloud')
  })

  it('extends inherited source lists on a route with a partial policy', async () => {
    const policy = await csp(fixture.url('/partial'))
    expect(policy).toContain('frame-ancestors \'none\'')
    expect(policy).toContain('connect-src \'self\' https://api.example.com https://runtime.convex.cloud wss://runtime.convex.cloud;')
    expect(policy).toContain('img-src \'self\' https://images.example.com https://runtime.convex.cloud;')
    expect(policy).toContain('media-src \'self\' https://media.example.com https://runtime.convex.cloud;')
  })

  it('does not add directives when neither they nor default-src restrict sources', async () => {
    const policy = await csp(fixture.url('/unrestricted'))
    expect(policy).toContain('frame-ancestors')
    expect(policy).not.toMatch(/(?:connect|default|img|media)-src/)
  })

  it('leaves a route that disables CSP untouched', async () => {
    expect(await csp(fixture.url('/disabled'))).toBe('')
  })

  it('uses the build-time origins for prerendered headers and HTML', async () => {
    const response = await fetch(fixture.url('/prerendered'))
    const html = await response.text()
    const meta = html.match(/<meta http-equiv="Content-Security-Policy"[^>]*>/)?.[0]
    for (const policy of [response.headers.get('content-security-policy'), meta]) {
      expect(policy).toContain('https://test.convex.cloud wss://test.convex.cloud')
      expect(policy).not.toContain('runtime.convex.cloud')
    }
  })
})

describe('nuxt-convex with csp: false', () => {
  const fixture = setupSubprocessE2E({ rootDir: fileURLToPath(new URL('../fixtures/security-off', import.meta.url)) })

  it('leaves the nuxt-security policy untouched', async () => {
    const policy = await csp(fixture.url('/'))
    expect(policy).toContain('img-src \'self\' data:')
    expect(policy).not.toContain('connect-src')
    expect(policy).not.toContain('convex.cloud')
  })
})
