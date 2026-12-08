import type { ConvexCspConfig } from '../../utils/csp'
import { useRuntimeConfig } from 'nuxt/server'
import { addConvexCspOrigins } from '../../utils/csp'

type Csp = Parameters<typeof addConvexCspOrigins>[0]
interface RenderContext {
  event: {
    context: {
      security?: { rules?: { headers?: false | { contentSecurityPolicy?: Csp } } }
    }
  }
}

/** Extend Nuxt Security's request-local merged rules before it renders the CSP header and prerendered meta tag. */
export default (nitroApp: { hooks: { hook: (name: string, fn: (response: unknown, context: RenderContext) => void) => void } }): void => {
  // SAFETY: the module writes `public.convex` from resolveConvexOptions() and registers this plugin only alongside it.
  const config = useRuntimeConfig().public.convex as ConvexCspConfig
  nitroApp.hooks.hook('render:response', (_, { event }) => {
    const headers = event.context.security?.rules?.headers
    if (headers)
      addConvexCspOrigins(headers.contentSecurityPolicy, config)
  })
}
