import NuxtConvex from '../../../src/module'

// The e2e test points NUXT_PUBLIC_CONVEX_URL at this app, whose server/api routes fake a Convex Auth backend.
export default defineNuxtConfig({
  modules: [NuxtConvex],
  convex: {
    url: 'http://127.0.0.1:3210',
    auth: { provider: 'convex-auth', signIn: ['auth:signInWithUsernamePassword'], allowedOrigins: ['https://app.example.com'] },
  },
})
