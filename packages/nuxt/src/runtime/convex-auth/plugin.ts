import type { IsAuthenticatedFn } from '@convex-dev/auth/ssr'
import type { ConvexPublicRuntimeConfig } from '../../types/config'
import { makeFunctionReference } from 'convex/server'
import { convexVueAuth } from '#convex/auth'
import { defineNuxtPlugin, useRuntimeConfig } from '#imports'

/**
 * Signs the Convex client in with Convex Auth. The refresh token stays in an httpOnly cookie,
 * and the browser fetches its access token from `<basePath>/refresh`, so no token is in the payload.
 */
export default defineNuxtPlugin({
  name: 'nuxt-convex:convex-auth',
  dependsOn: ['nuxt-convex'],
  setup(nuxtApp) {
    const { app, public: { convex } } = useRuntimeConfig()
    // SAFETY: the module writes `public.convex` from resolveConvexOptions() before it registers this plugin.
    const config = convex as ConvexPublicRuntimeConfig
    const basePath = `${app.baseURL.replace(/\/$/, '')}${config.auth.basePath.replace(/\/$/, '')}`
    nuxtApp.vueApp.use(convexVueAuth, {
      ssr: { signInRoute: `${basePath}/signin`, refreshRoute: `${basePath}/refresh`, signOutRoute: `${basePath}/signout` },
      // SAFETY: `auth:isAuthenticated` is the query that Convex Auth's setup exports from `convex/auth.ts`.
      api: { isAuthenticated: makeFunctionReference<'query'>('auth:isAuthenticated') as IsAuthenticatedFn },
    })
  },
})
