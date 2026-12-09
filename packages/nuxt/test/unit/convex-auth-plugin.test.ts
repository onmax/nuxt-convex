import type { NuxtApp, Plugin } from 'nuxt/app'
import { describe, expect, it, vi } from 'vitest'
import convexAuthPlugin from '../../src/runtime/convex-auth/plugin'

const { convexVueAuth, useRuntimeConfig } = vi.hoisted(() => ({
  convexVueAuth: vi.fn(),
  useRuntimeConfig: vi.fn(),
}))

vi.mock('#convex/auth', () => ({ convexVueAuth }))
vi.mock('#imports', () => ({
  defineNuxtPlugin: (plugin: { setup: Plugin }) => plugin.setup,
  useRuntimeConfig,
}))

describe('convex auth browser routes', () => {
  it.each([['/', ''], ['/portal/', '/portal']])('uses the runtime app base %s', (baseURL, mount) => {
    useRuntimeConfig.mockReturnValue({ app: { baseURL }, public: { convex: { auth: { basePath: '/custom/auth/' } } } })
    const use = vi.fn()

    convexAuthPlugin({ vueApp: { use } } as unknown as NuxtApp)

    expect(use).toHaveBeenCalledWith(convexVueAuth, expect.objectContaining({ ssr: {
      signInRoute: `${mount}/custom/auth/signin`,
      refreshRoute: `${mount}/custom/auth/refresh`,
      signOutRoute: `${mount}/custom/auth/signout`,
    } }))
  })
})
