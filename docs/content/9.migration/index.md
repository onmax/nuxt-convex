---
title: Migration
description: Move to nuxt-convex or vue-convex from convex-vue, convex-nuxt, or convex/react and convex/nextjs.
---

Each guide maps every public export of the source library to its `nuxt-convex` or `vue-convex` counterpart, and lists where behavior differs.

::card-group
:::card
---
icon: i-lucide-package
to: /migration/from-convex-vue
title: 'From convex-vue'
---
The Vue plugin and its five composables.
:::

:::card
---
icon: i-lucide-package
to: /migration/from-convex-nuxt
title: 'From convex-nuxt'
---
The Nuxt module that wraps `convex-vue`.
:::

:::card
---
icon: i-lucide-atom
to: /migration/from-convex-react
title: 'From convex/react and convex/nextjs'
---
The official React hooks and the Next.js server helpers.
:::
::

## Versions these guides were written against

| Library | Version | Read from |
| --- | --- | --- |
| `convex-vue` | 0.1.5 | the published package's type declarations and `dist/index.mjs` |
| `convex-nuxt` | 0.1.5 | the published package's `dist/module.mjs` and `dist/runtime/plugin.js` |
| `convex` (`convex/react`, `convex/nextjs`) | 1.51.1 | the published package's type declarations |

If a newer release of the source library changes an export, trust its documentation over the tables here.

## Three differences that apply to every migration

- **Server fetching is opt-in per query.** With SSR fetching enabled, `await useConvexQuery(...)` or call `suspense()` to start the fetch. Nuxt [hydrates the result automatically](/nuxt-module/ssr-and-hydration); standalone Vue needs a [`hydration` adapter](/migration/from-convex-vue#query) to reuse the result in the browser.
- **Errors are refs.** Query, mutation and pagination errors land in an `error` ref. Awaiting a query never rejects. Use `suspense()` if you want a rejection.
- **The token stays on the server.** In Nuxt, the server resolves the Convex JWT per request and the payload carries only `isAuthenticated`. See [Authenticated SSR](/nuxt-module/authenticated-ssr).
