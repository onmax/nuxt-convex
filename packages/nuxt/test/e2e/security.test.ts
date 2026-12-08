import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { setupSubprocessE2E } from '../helpers/subprocess-e2e'

async function csp(url: string): Promise<string> {
  const res = await fetch(url)
  return res.headers.get('content-security-policy') ?? ''
}

describe('nuxt-convex with nuxt-security', () => {
  const fixture = setupSubprocessE2E({ rootDir: fileURLToPath(new URL('../fixtures/security', import.meta.url)) })

  it('adds the Convex origins and keeps the user sources', async () => {
    const policy = await csp(fixture.url('/'))
    expect(policy).toMatch(/connect-src 'self' https:\/\/api\.example\.com https:\/\/test\.convex\.cloud wss:\/\/test\.convex\.cloud;/)
    expect(policy).toMatch(/img-src [^;]*https:\/\/test\.convex\.cloud/)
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
