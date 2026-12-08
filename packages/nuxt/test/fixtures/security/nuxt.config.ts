import NuxtConvex from '../../../src/module'

export default defineNuxtConfig({
  modules: ['nuxt-security', NuxtConvex],
  convex: {
    url: 'https://test.convex.cloud',
    storage: true,
  },
  security: {
    headers: {
      contentSecurityPolicy: {
        'connect-src': ['\'self\'', 'https://api.example.com'],
        'img-src': ['\'self\'', 'https://images.example.com'],
        'media-src': ['\'self\'', 'https://media.example.com'],
      },
    },
  },
  routeRules: {
    '/disabled': { security: { headers: { contentSecurityPolicy: false } } },
    '/partial': { security: { headers: { contentSecurityPolicy: { 'frame-ancestors': '\'none\'' } } } },
    '/unrestricted': {
      security: {
        headers: {
          contentSecurityPolicy: { 'default-src': false, 'connect-src': false, 'img-src': false, 'media-src': false },
        },
      },
    },
    '/prerendered': { prerender: true },
  },
})
