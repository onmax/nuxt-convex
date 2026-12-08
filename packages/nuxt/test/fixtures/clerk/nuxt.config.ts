import NuxtConvex from '../../../src/module'

export default defineNuxtConfig({
  modules: [NuxtConvex, '@clerk/nuxt'],
  convex: {
    url: 'https://test.convex.cloud',
  },
})
