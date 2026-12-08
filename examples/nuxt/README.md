# Nuxt Convex starter

A Nuxt app with [nuxt-convex](https://nuxt-convex.onmax.me): one `tasks` table, a query and a mutation, and a page that renders on the server and stays live in the browser.

```bash
npm create nuxt@latest my-app -- -t gh:onmax/nuxt-convex/examples/nuxt
cd my-app
npm install
```

Start Convex in one terminal. It creates a deployment, writes `CONVEX_URL` to `.env.local`, pushes `convex/`, and regenerates `convex/_generated/`:

```bash
npx convex dev
```

Start Nuxt in another:

```bash
npm run dev
```

Open the page in two tabs and add a task in one: the other updates without a reload.

For production builds, set `CONVEX_URL` (see `.env.example`).

`convex/_generated/` is a committed stub so the app builds before you have a deployment. `npx convex dev` replaces it.
