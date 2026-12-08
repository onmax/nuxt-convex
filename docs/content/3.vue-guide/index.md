---
title: Guide
description: "Learn the shared Vue runtime for Convex: plugin setup, query and mutation patterns, pagination, storage, auth, and advanced runtime control."
---

This section is the task-focused guide for `vue-convex`. Use it when you want to build with the shared Vue runtime or understand the behavior that also sits underneath the Nuxt module.

## Read this section in order if you are new

1. [Installation](/vue-guide/installation)
2. [Queries](/vue-guide/queries)
3. [Mutations & Actions](/vue-guide/mutations-and-actions)
4. [Pagination](/vue-guide/pagination)

Then branch into:

- [File Storage](/vue-guide/file-storage)
- [Controller](/vue-guide/controller)
- [Authentication](/vue-guide/authentication)
- [Connection State](/vue-guide/connection-state)
- [Server Rendering](/vue-guide/server-rendering), only if you run your own SSR

## Read by task

::card-group
:::card
---
icon: i-lucide-download
to: /vue-guide/installation
title: 'Install and verify'
---
Register the plugin and run the first query.
:::

:::card
---
icon: i-lucide-search
to: /vue-guide/queries
title: 'Subscribe to data'
---
Use reactive arguments, `status` and errors, auth modes and skip logic.
:::

:::card
---
icon: i-lucide-list
to: /vue-guide/pagination
title: 'Build paginated feeds'
---
Load more results, reset on filter changes, and use optimistic helpers.
:::

:::card
---
icon: i-lucide-sliders-horizontal
to: /vue-guide/controller
title: 'Manage the connection'
---
Connect later, reconfigure the runtime, or work with the raw clients.
:::
::

## DevTools

In development, `convexVue` adds a **Convex** inspector to [Vue DevTools](https://devtools.vuejs.org). It has three nodes:

- **Connection**: the controller status, the deployment URL, and the fields of the client's `connectionState()` when available.
- **Auth**: `isLoading`, `isAuthenticated`, and the issuer and expiry of the current token when available. The token itself is never shown.
- **Queries**: one entry per distinct query and args subscribed through `useConvexQuery` or `useConvexQueries`, with its status, number of mounted consumers, last update, and whether [`keepAlive`](/api-reference/use-convex-query#keepalive) is holding it. Select one to see its data or error. `useConvexPaginatedQuery` and direct SDK subscriptions are not tracked.

The inspector is imported only when `process.env.NODE_ENV` isn't `'production'`, so production builds leave it out.

## Related sections

- Read [Convex Patterns](/convex-patterns) for the backend model behind these guides
- Read [API Reference](/api-reference) when you need exact signatures instead of walkthroughs
