import NuxtConvex from '../../../src/module'

export default defineNuxtConfig({
  modules: ['nuxt-security', NuxtConvex],
  convex: {
    url: 'https://test.convex.cloud',
    storage: true,
  },
  security: {
    headers: {
      contentSecurityPolicy: { 'connect-src': ['\'self\'', 'https://api.example.com'] },
    },
  },
})
