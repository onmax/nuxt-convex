---
title: Integrations
description: Add the Nuxt-side integrations documented and exercised in this repo.
---

Use this section after the core module is already installed. These guides cover the supported Nuxt-side extension points around `nuxt-convex`.

## Available integrations

::card-group
:::card
---
icon: i-lucide-shield
to: /integrations/better-auth
title: 'Better Auth'
---
Run Better Auth inside Convex, proxy it through your app, and render signed-in pages on the server.
:::

:::card
---
icon: i-lucide-key-round
to: /integrations/convex-auth
title: 'Convex Auth'
---
Sign in with Convex Auth, keep the session in httpOnly cookies, and render signed-in pages on the server.
:::

:::card
---
icon: i-lucide-key-round
to: /integrations/clerk
title: 'Clerk'
---
Sign users in with `@clerk/nuxt` and run SSR queries, server routes and the realtime client as them.
:::

:::card
---
icon: i-lucide-cloud
to: /integrations/r2
title: 'Cloudflare R2'
---
Upload files to R2 through the Convex R2 component and the Nuxt-side upload helper.
:::

:::card
---
icon: i-lucide-key-round
to: /integrations/auth0
title: 'Auth0'
---
Pass an Auth0 ID token from `@auth0/auth0-nuxt` to the `convex:token` hook and the browser token fetcher.
:::

:::card
---
icon: i-lucide-building-2
to: /integrations/workos-authkit
title: 'WorkOS AuthKit'
---
Sign in with AuthKit through the WorkOS Node SDK and feed its access token to Convex.
:::
::

## Before you start

- Install and verify the core module first through [Getting Started](/getting-started/installation)
- Keep the Nuxt-specific setup in this section
- Use [Authenticated SSR](/nuxt-module/authenticated-ssr) for providers other than Better Auth, Clerk and Convex Auth
- Use [Convex Patterns](/convex-patterns) and [API Reference](/api-reference) for the shared runtime details
