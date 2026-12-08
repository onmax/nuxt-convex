import NuxtConvex from '../../../src/module'

export default defineNuxtConfig({
  modules: [NuxtConvex, 'nuxt-security'],
  convex: {
    url: 'https://test.convex.cloud',
    csp: false,
  },
})
