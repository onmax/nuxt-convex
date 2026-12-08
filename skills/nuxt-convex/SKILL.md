---
name: nuxt-convex
description: Use when adding Convex to a Nuxt app or writing Convex queries, mutations, SSR, auth or file storage in Nuxt with the nuxt-convex module (useConvexQuery, useConvexMutation, #convex/api).
---

# nuxt-convex

`nuxt-convex` is a Nuxt module for [Convex](https://convex.dev). A query awaited in a page runs on the server during SSR, then subscribes over WebSocket in the browser. The main composables are auto-imported.

Docs: https://nuxt-convex.onmax.me. Docs MCP server: https://nuxt-convex.onmax.me/mcp. Read the docs for any API detail not covered here; do not guess signatures.

## Install

```bash
pnpm add nuxt-convex convex
npx convex dev                    # creates a deployment, writes CONVEX_URL to .env.local, generates convex/_generated/
```

```ts
// nuxt.config.ts
export default defineNuxtConfig({ modules: ['nuxt-convex'] })
```

Needs Nuxt `>=4.6.0 <6.0.0` and `convex >=1.48.0`. Keep `npx convex dev` running while you work. More in [references/install.md](references/install.md).

## Configure the URL

Resolution order: `convex.url` in `nuxt.config.ts`, `CONVEX_URL`, `NUXT_PUBLIC_CONVEX_URL`, `VITE_CONVEX_URL`. At run time `NUXT_PUBLIC_CONVEX_URL` overrides the build-time value. In dev the module reads `.env.local`. Production builds need `CONVEX_URL` set.

## Queries and mutations

Write functions in `convex/` (the folder is found across Nuxt layers):

```ts
// convex/tasks.ts
import { v } from 'convex/values'
import { mutation, query } from './_generated/server'

export const list = query({ args: {}, handler: ctx => ctx.db.query('tasks').order('desc').collect() })
export const add = mutation({ args: { text: v.string() }, handler: (ctx, { text }) => ctx.db.insert('tasks', { text }) })
```

Define the table in `convex/schema.ts`. Use the generated API in pages:

```vue
<script setup lang="ts">
import { api } from '#convex/api'

const { data: tasks } = await useConvexQuery(api.tasks.list)
const { mutate: addTask, isPending } = useConvexMutation(api.tasks.add)
</script>
```

- `useConvexQuery(ref, args?, options?)` returns `data`, `error`, `status`. Args may be refs or getters; `'skip'` pauses it.
- `useConvexMutation(ref)` returns `mutate`, `error`, `isPending`. `useConvexAction(ref)` returns `execute`.
- `useConvexPaginatedQuery`, `useConvexQueries`, `useConvexConnectionState` and the `<ConvexQuery>` / `<ConvexPaginatedQuery>` components are also auto-imported.
- To access the raw client in browser code, explicitly `import { useConvexClient } from '#convex/advanced'`.

## SSR

`await useConvexQuery(...)` fetches during SSR and the result travels in the payload. Without `await` the query only loads in the browser. `convex: { server: false }` (or `{ server: false }` on one query) skips SSR fetching. See https://nuxt-convex.onmax.me/nuxt-module/ssr-and-hydration.

## Auth

- Better Auth: install `@nuxtjs/better-auth`, `@convex-dev/better-auth` and `better-auth`; the module exchanges the session cookie for a Convex JWT on the server. Pin versions as in https://nuxt-convex.onmax.me/integrations/better-auth.
- Other providers (Clerk, Auth0, WorkOS): use `convex: { auth: { provider: false } }` and set `ctx.token` in the `convex:token` hook for server requests. That hook does not authenticate the browser. Configure `useConvexAuth({ fetchToken })` once in a client plugin that depends on `nuxt-convex`. Return a Convex JWT from your provider (or a session-backed server endpoint), and return `null` when signed out. See https://nuxt-convex.onmax.me/nuxt-module/authenticated-ssr#browser-authenticate-the-realtime-client.
- `useConvexAuth()`, `<ConvexAuthenticated>`, `<ConvexUnauthenticated>`, `<ConvexAuthLoading>` render by auth state. Server helpers: `getConvexToken`, `requireConvexAuth`, `serverConvexQuery` from `#convex/server`.

## File storage

Set `convex: { storage: true }`. The module scaffolds `convex/_hub/storage.ts` once and auto-imports `useConvexStorage` and `useConvexUpload`. The scaffold checks sign-in, not ownership. For private files, store the uploader and filename alongside each storage ID in your own table, and enforce ownership in the server-side `getUrl` and `remove` handlers before returning a URL or deleting a file. See https://nuxt-convex.onmax.me/nuxt-module/file-storage. For Cloudflare R2 use `convex: { r2: true }` and `useConvexR2Upload`.

## Rules

- Import the API from `#convex/api`, not from a relative `_generated` path.
- Never commit `.env.local`. Check `convex/_generated/` exists before typechecking: run `npx convex dev` (or `npx convex codegen`).
- When unsure, search the docs through the MCP server instead of inventing an option.
