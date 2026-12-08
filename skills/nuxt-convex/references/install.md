# Install nuxt-convex

## New app from the starter

```bash
npm create --yes nuxt@latest my-app -- -t gh:onmax/nuxt-convex/examples/nuxt --packageManager npm --no-gitInit --no-install
cd my-app
npm install
```

From `my-app`, start `npx convex dev` in one terminal. Convex may prompt for deployment setup. Once it is ready, run `npm run dev` from `my-app` in a second terminal.

The starter has one `tasks` table, `convex/tasks.ts` (`list`, `add`) and a page using `await useConvexQuery` and `useConvexMutation`.

## Existing Nuxt app

1. `pnpm add nuxt-convex convex` (or npm/yarn/bun).
2. Add `modules: ['nuxt-convex']` to `nuxt.config.ts`.
3. Create `convex/schema.ts` and a function file such as `convex/tasks.ts`.
4. Run `npx convex dev`. It prompts you to log in or create a project, pushes the functions, writes `CONVEX_URL` to `.env.local` and generates `convex/_generated/`.
5. Use `import { api } from '#convex/api'` in a page.

## Verify

Open the page in two tabs. A fresh deployment shows no tasks. Add a task in one tab and confirm it appears in both without reloading.

## Without a Convex account

See https://nuxt-convex.onmax.me/getting-started/local-development.

## Deploy

Set `CONVEX_URL` in the build environment. See https://nuxt-convex.onmax.me/nuxt-module/deployment.

## Vue without Nuxt

Use `vue-convex` instead: https://nuxt-convex.onmax.me/vue-guide/installation.
