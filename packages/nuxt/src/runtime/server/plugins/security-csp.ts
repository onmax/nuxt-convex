import type { ConvexCspConfig } from '../../utils/csp'
import { useRuntimeConfig } from 'nuxt/server'
import { addConvexCspOrigins } from '../../utils/csp'

type CspRoutes = Parameters<typeof addConvexCspOrigins>[0]

// Registered only when `nuxt-security` is installed. It reads the URL at runtime, so
// `NUXT_PUBLIC_CONVEX_URL` overrides are covered too. A Nitro plugin is its default export,
// which Nitro calls with the app.
export default (nitroApp: { hooks: { hook: (name: string, fn: (routes: CspRoutes) => void) => void } }): void => {
  nitroApp.hooks.hook('nuxt-security:routeRules', (routes) => {
    // SAFETY: the module writes `public.convex`; it's absent only outside a nuxt-convex app.
    addConvexCspOrigins(routes, useRuntimeConfig().public.convex as ConvexCspConfig)
  })
}
