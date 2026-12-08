import type { EffectScope } from 'vue'
import type { ConvexPublicRuntimeConfig } from '../../types/config'
import { useAuth } from '@clerk/nuxt/composables'
import { effectScope, watch } from 'vue'
import { useConvexAuth } from '#convex'
import { defineNuxtPlugin, useRuntimeConfig } from '#imports'
import { createClerkTokenFetcher } from './token'

/**
 * Keeps the Convex client's identity in sync with the Clerk session: a new session or
 * organization sets auth again, sign-out clears it so the previous user's JWT is never reused.
 * Server-side, the Convex plugin reads the token from `event.context.$convexToken`.
 */
export default defineNuxtPlugin({
  name: 'nuxt-convex:clerk',
  dependsOn: ['nuxt-convex'],
  setup(nuxtApp) {
    // SAFETY: the module writes `public.convex` from resolveConvexOptions() before it registers this plugin.
    const config = useRuntimeConfig().public.convex as ConvexPublicRuntimeConfig
    // `useAuth` injects Clerk's context, which @clerk/nuxt's plugin provides on the app
    const { isLoaded, getToken, sessionClaims, sessionId, orgId, orgRole } = nuxtApp.vueApp.runWithContext(() => useAuth())
    let scope: EffectScope | undefined

    const whenLoaded = (): Promise<void> => new Promise((resolve) => {
      const stop = watch(isLoaded, (value) => {
        if (value) {
          queueMicrotask(() => stop())
          resolve()
        }
      }, { immediate: true })
    })

    function authenticate(): void {
      scope?.stop()
      scope = effectScope(true)
      const fetchToken = createClerkTokenFetcher({
        template: config.auth.jwtTemplate ?? 'convex',
        whenLoaded,
        getToken: () => getToken.value,
        getSessionClaims: () => sessionClaims.value,
      })
      // `useConvexAuth` injects the Convex runtime, which needs the app context
      nuxtApp.runWithContext(() => scope!.run(() => useConvexAuth({ fetchToken })))
    }

    // Before Clerk loads the fetcher waits, so Convex reports `isLoading` instead of signed out
    authenticate()

    // The token carries the organization, so switching it needs a new one
    watch(() => isLoaded.value ? sessionId.value ? `${sessionId.value}:${orgId.value ?? ''}:${orgRole.value ?? ''}` : null : undefined, (key, previous) => {
      if (key) {
        if (!scope || previous !== undefined)
          authenticate()
        return
      }
      // Disposing the scope clears the client's auth
      scope?.stop()
      scope = undefined
    })
  },
})
