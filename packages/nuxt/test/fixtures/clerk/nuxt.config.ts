import Clerk from '@clerk/nuxt'
import NuxtConvex from '../../../src/module'

export default defineNuxtConfig({
  modules: [NuxtConvex, [Clerk, {}]],
  imports: { scan: false },
  convex: {
    url: 'https://test.convex.cloud',
  },
})
