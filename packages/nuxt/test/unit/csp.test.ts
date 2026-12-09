import { describe, expect, it } from 'vitest'
import { resolveConvexOptions } from '../../src/internal/options'
import { addConvexCspOrigins } from '../../src/runtime/utils/csp'

const config = { url: 'https://happy-otter-123.convex.cloud' }

describe('addConvexCspOrigins', () => {
  it('adds the https and wss origins to connect-src', () => {
    const policy = { 'connect-src': ['\'self\''] }
    addConvexCspOrigins(policy, config)
    expect(policy).toEqual({
      'connect-src': ['\'self\'', 'https://happy-otter-123.convex.cloud', 'wss://happy-otter-123.convex.cloud'],
    })
  })

  it('keeps user directives, accepts string values and dedupes', () => {
    const policy = { 'connect-src': 'https://api.example.com https://happy-otter-123.convex.cloud', 'script-src': ['\'self\''] }
    addConvexCspOrigins(policy, config)
    expect(policy).toEqual({
      'connect-src': ['https://api.example.com', 'https://happy-otter-123.convex.cloud', 'wss://happy-otter-123.convex.cloud'],
      'script-src': ['\'self\''],
    })
  })

  it('starts from default-src when connect-src is absent', () => {
    const policy = { 'default-src': ['\'none\''] }
    addConvexCspOrigins(policy, config)
    expect(policy).toEqual({
      'default-src': ['\'none\''],
      'connect-src': ['\'none\'', 'https://happy-otter-123.convex.cloud', 'wss://happy-otter-123.convex.cloud'],
    })
  })

  it('does not narrow an unrestricted policy', () => {
    const policy = { 'connect-src': false, 'default-src': false }
    addConvexCspOrigins(policy, { ...config, storage: true })
    expect(policy).toEqual({ 'connect-src': false, 'default-src': false })
  })

  it('uses ws for a local backend and adds an explicit site origin', () => {
    const policy = { 'connect-src': ['\'self\''] }
    addConvexCspOrigins(policy, { url: 'http://127.0.0.1:3210', siteUrl: 'https://auth.example.com/' })
    expect(policy['connect-src']).toEqual(['\'self\'', 'http://127.0.0.1:3210', 'ws://127.0.0.1:3210', 'https://auth.example.com'])
  })

  it('opens img-src and media-src for storage only', () => {
    const without = { 'img-src': ['\'self\''] }
    addConvexCspOrigins(without, config)
    expect(without['img-src']).toEqual(['\'self\''])

    const stored = { 'img-src': ['\'self\'', 'data:'], 'media-src': ['\'self\''] }
    addConvexCspOrigins(stored, { ...config, storage: true })
    expect(stored).toMatchObject({
      'img-src': ['\'self\'', 'data:', 'https://happy-otter-123.convex.cloud'],
      'media-src': ['\'self\'', 'https://happy-otter-123.convex.cloud'],
    })
  })

  it('does nothing without a url', () => {
    const policy = { 'connect-src': ['\'self\''] }
    addConvexCspOrigins(policy, {})
    expect(policy).toEqual({ 'connect-src': ['\'self\''] })
  })
})

describe('csp option', () => {
  it('is on unless set to false', () => {
    expect(resolveConvexOptions({}, { env: {} }).csp).toBe(true)
    expect(resolveConvexOptions({ csp: false }, { env: {} }).csp).toBe(false)
  })
})
