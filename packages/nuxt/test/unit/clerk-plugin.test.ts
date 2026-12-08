import type { NuxtApp, Plugin } from 'nuxt/app'
import { describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, onScopeDispose, shallowRef } from 'vue'
import clerkPlugin from '../../src/runtime/clerk/plugin'

const { useAuth, setAuth, clearAuth } = vi.hoisted(() => ({
  useAuth: vi.fn(),
  setAuth: vi.fn(),
  clearAuth: vi.fn(),
}))

vi.mock('@clerk/nuxt/composables', () => ({ useAuth }))
vi.mock('#imports', () => ({
  defineNuxtPlugin: (plugin: { setup: Plugin }) => plugin.setup,
  useRuntimeConfig: () => ({ public: { convex: { auth: {} } } }),
}))
vi.mock('#convex', () => ({
  useConvexAuth: (options: unknown) => {
    setAuth(options)
    onScopeDispose(clearAuth)
  },
}))

async function withClerk(initialSession: string | undefined, test: (setSession: (id: string | null | undefined) => Promise<void>) => Promise<void>) {
  vi.clearAllMocks()
  const isLoaded = shallowRef(initialSession !== undefined)
  const sessionId = shallowRef<string | null | undefined>(initialSession)
  useAuth.mockReturnValue({
    isLoaded,
    sessionId,
    getToken: shallowRef(vi.fn()),
    sessionClaims: shallowRef(null),
    orgId: shallowRef(null),
    orgRole: shallowRef(null),
  })

  const runWithContext = <Result>(fn: () => Result) => fn()
  const scope = effectScope()
  const setSession = async (id: string | null | undefined) => {
    isLoaded.value = id !== undefined
    sessionId.value = id
    await nextTick()
  }
  try {
    scope.run(() => clerkPlugin({ runWithContext, vueApp: { runWithContext } } as NuxtApp))
    await test(setSession)
  }
  finally {
    await setSession(null)
    scope.stop()
  }
}

describe('clerk client auth bridge', () => {
  it('keeps the initial auth attachment while Clerk first loads', async () => {
    await withClerk(undefined, async (setSession) => {
      expect(setAuth).toHaveBeenCalledTimes(1)
      await setSession('first')
      expect(setAuth).toHaveBeenCalledTimes(1)
      expect(clearAuth).not.toHaveBeenCalled()
    })
  })

  it.each([null, 'second'])('clears the old session before transitioning through loading to %s', async (nextSession) => {
    await withClerk('first', async (setSession) => {
      expect(setAuth).toHaveBeenCalledTimes(1)

      await setSession(undefined)
      expect(clearAuth).toHaveBeenCalledTimes(1)
      expect(setAuth).toHaveBeenCalledTimes(1)

      await setSession(nextSession)
      expect(clearAuth).toHaveBeenCalledTimes(1)
      expect(setAuth).toHaveBeenCalledTimes(nextSession ? 2 : 1)
    })
  })
})
