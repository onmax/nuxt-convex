import { describe, expect, it } from 'vitest'
import { resolveConvexOptions } from '../../src/internal/options'
import { addConvexCspOrigins } from '../../src/runtime/utils/csp'

const config = { url: 'https://happy-otter-123.convex.cloud' }

function routes(csp: Record<string, string | string[] | boolean> | false) {
  return { '/**': { headers: { contentSecurityPolicy: csp } } }
}

describe('addConvexCspOrigins', () => {
  it('adds the https and wss origins to connect-src', () => {
    const rules = routes({ 'connect-src': ['\'self\''] })
    addConvexCspOrigins(rules, config)
    expect(rules['/**'].headers.contentSecurityPolicy).toEqual({
      'connect-src': ['\'self\'', 'https://happy-otter-123.convex.cloud', 'wss://happy-otter-123.convex.cloud'],
    })
  })

  it('keeps user directives, accepts string values and dedupes', () => {
    const rules = routes({ 'connect-src': 'https://api.example.com https://happy-otter-123.convex.cloud', 'script-src': ['\'self\''] })
    addConvexCspOrigins(rules, config)
    expect(rules['/**'].headers.contentSecurityPolicy).toEqual({
      'connect-src': ['https://api.example.com', 'https://happy-otter-123.convex.cloud', 'wss://happy-otter-123.convex.cloud'],
      'script-src': ['\'self\''],
    })
  })

  it('starts from default-src when connect-src is absent', () => {
    const rules = routes({ 'default-src': ['\'none\''] })
    addConvexCspOrigins(rules, config)
    expect(rules['/**'].headers.contentSecurityPolicy['connect-src']).toEqual(['\'none\'', 'https://happy-otter-123.convex.cloud', 'wss://happy-otter-123.convex.cloud'])
  })

  it('leaves a disabled policy alone', () => {
    const rules = routes(false)
    addConvexCspOrigins(rules, config)
    expect(rules['/**'].headers.contentSecurityPolicy).toBe(false)
  })

  it('uses ws for a local backend and adds an explicit site origin', () => {
    const rules = routes({ 'connect-src': ['\'self\''] })
    addConvexCspOrigins(rules, { url: 'http://127.0.0.1:3210', siteUrl: 'https://auth.example.com/' })
    expect(rules['/**'].headers.contentSecurityPolicy['connect-src']).toEqual(['\'self\'', 'http://127.0.0.1:3210', 'ws://127.0.0.1:3210', 'https://auth.example.com'])
  })

  it('opens img-src and media-src for storage only', () => {
    const without = routes({ 'img-src': ['\'self\''] })
    addConvexCspOrigins(without, config)
    expect(without['/**'].headers.contentSecurityPolicy['img-src']).toEqual(['\'self\''])

    const stored = routes({ 'img-src': ['\'self\'', 'data:'], 'media-src': ['\'self\''] })
    addConvexCspOrigins(stored, { ...config, storage: true })
    expect(stored['/**'].headers.contentSecurityPolicy).toMatchObject({
      'img-src': ['\'self\'', 'data:', 'https://happy-otter-123.convex.cloud'],
      'media-src': ['\'self\'', 'https://happy-otter-123.convex.cloud'],
    })
  })

  it('does nothing without a url, and skips routes without a policy', () => {
    const rules = { ...routes({ 'connect-src': ['\'self\''] }), '/api/**': { headers: false as const }, '/x': {} }
    addConvexCspOrigins(rules, {})
    expect(rules['/**'].headers.contentSecurityPolicy).toEqual({ 'connect-src': ['\'self\''] })
    addConvexCspOrigins(rules, config)
    expect(rules['/api/**']).toEqual({ headers: false })
  })
})

describe('csp option', () => {
  it('is on unless set to false', () => {
    expect(resolveConvexOptions({}, { env: {} }).csp).toBe(true)
    expect(resolveConvexOptions({ csp: false }, { env: {} }).csp).toBe(false)
  })
})
