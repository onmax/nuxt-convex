---
title: 'VUE_CONVEX_R0010: Convex Auth is not installed'
description: 'useConvexAuthActions() ran in an app without the Convex Auth plugin.'
navigation: false
---

Code: `VUE_CONVEX_R0010`<br>
Level: error<br>
Package: `vue-convex`

## What this error means

`useConvexAuthActions()` ran in an app without the Convex Auth plugin.

## Why this happens

- In Vue, `convexVueAuth` from `vue-convex/auth` is not installed.
- In Nuxt, the app uses another auth provider.

## How to fix it

Install `convexVueAuth` after `convexVue`, with the functions `setupConvexAuth` exports from `convex/auth.ts`:

```ts [main.ts]
import { convexVueAuth } from 'vue-convex/auth'

app.use(convexVueAuth, { api: api.auth })
```
