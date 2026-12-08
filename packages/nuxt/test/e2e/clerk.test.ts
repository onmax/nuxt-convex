import type { NuxtConfig } from '@nuxt/schema'
import { fileURLToPath } from 'node:url'
import { loadNuxt } from '@nuxt/kit'
import { describe, expect, it } from 'vitest'

const rootDir = fileURLToPath(new URL('../fixtures/clerk', import.meta.url))

// Module setup only: no build, so these stay fast
async function setupModule(overrides: NuxtConfig = {}) {
  const nuxt = await loadNuxt({ cwd: rootDir, dev: false, overrides })
  try {
    const plugins = nuxt.options.plugins.map(plugin => typeof plugin === 'string' ? { src: plugin } : plugin)
    return {
      plugins,
      tokenPlugin: plugins.find(plugin => /runtime\/clerk\/plugin(?:\.\w+)?$/.test(plugin.src)),
      proxy: nuxt.options.serverHandlers.find(handler => /runtime\/server\/routes\/auth-proxy(?:\.\w+)?$/.test(String(handler.handler))),
      convex: nuxt.options.runtimeConfig.public.convex as Record<string, any>,
    }
  }
  finally {
    await nuxt.close()
  }
}

describe('clerk integration', () => {
  it('picks the clerk provider and registers the client token plugin after Clerk\'s', async () => {
    const { plugins, tokenPlugin, proxy, convex } = await setupModule()
    const clerkIndex = plugins.findIndex(plugin => /@clerk\/nuxt\/.*runtime\/plugin(?:\.\w+)?$/.test(plugin.src))

    expect(clerkIndex).toBeGreaterThanOrEqual(0)
    expect(tokenPlugin).toMatchObject({ mode: 'client' })
    expect(plugins.indexOf(tokenPlugin!)).toBeGreaterThan(clerkIndex)
    expect(proxy).toBeUndefined()
    expect(convex.auth).toEqual({ provider: 'clerk', basePath: '/api/auth', proxy: false, jwtTemplate: 'convex' })
  })

  it('honours a custom JWT template', async () => {
    const { convex, tokenPlugin } = await setupModule({ convex: { auth: { provider: 'clerk', jwtTemplate: 'my-convex' } } } as NuxtConfig)
    expect(tokenPlugin).toMatchObject({ mode: 'client' })
    expect(convex.auth.jwtTemplate).toBe('my-convex')
  })

  it('does nothing auth-related with convex.auth: false', async () => {
    const { tokenPlugin, convex } = await setupModule({ convex: { auth: false } } as NuxtConfig)

    expect(tokenPlugin).toBeUndefined()
    expect(convex.auth.provider).toBe('none')
  })
})
