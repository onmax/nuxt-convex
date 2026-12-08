import type { ObjectPlugin } from 'vue'
import type { ConvexVueOptions } from './internal/runtime'
import { CONVEX_VUE_KEY, createConvexRuntimeContext } from './internal/runtime'

export const convexVue: ObjectPlugin<ConvexVueOptions> = {
  install(app, options = {}) {
    const context = createConvexRuntimeContext(options)
    app.provide(CONVEX_VUE_KEY, context)
    app.onUnmount(() => context.controller.disconnect())

    // eslint-disable-next-line node/prefer-global/process -- the consumer's bundler replaces process.env.NODE_ENV, so production builds drop the import
    if (process.env.NODE_ENV !== 'production' && !context.isServer)
      void import('./internal/devtools').then(({ setupConvexDevtools }) => setupConvexDevtools(app, context))
  },
}
