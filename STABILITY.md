# Stability

How `vue-convex` and `nuxt-convex` follow [semver](https://semver.org) from 1.0.0 on. Both packages are versioned together and released with the same number.

## Covered public surface

A change that breaks anything in this list needs a major release.

### vue-convex

- `vue-convex`: `convexVue`, `useConvexQuery`, `useConvexQueries`, `useConvexMutation`, `useConvexAction`, `useConvexPaginatedQuery`, `useConvexAuth`, `useConvexConnectionState`, `isConvexError`, `ConvexAuthenticated`, `ConvexUnauthenticated`, `ConvexAuthLoading`, the pagination helpers (`insertAtTop`, `insertAtPosition`, `insertAtBottomIfLoaded`, `optimisticallyUpdateValueInPaginatedQuery`), and the types exported next to them.
- `vue-convex/storage`: `convexVueStorage`, `useConvexStorage`, `useConvexUpload` and their types.
- Their arguments, return shapes, option names and defaults, and the `ConvexVueOptions` accepted by `convexVue`.

### nuxt-convex

- Module options under `convex` in `nuxt.config.ts` (`url`, `siteUrl`, `dir`, `ssr`, `storage`, `r2`, `clientOptions`, `auth`, `devtools`), their defaults, and the runtime config keys and environment variables that override them (`NUXT_PUBLIC_CONVEX_URL`, `NUXT_PUBLIC_CONVEX_SITE_URL`).
- Auto-imports: the `vue-convex` composables and `isConvexError` above; `useConvexStorage` and `useConvexUpload` with `storage: true`; `useConvexR2Upload` with `r2: true`.
- Auto-registered components: `ConvexQuery`, `ConvexPaginatedQuery`, `ConvexAuthenticated`, `ConvexUnauthenticated`, `ConvexAuthLoading`.
- Aliases: `#convex`, `#convex/api`, `#convex/storage`, and the server-only `#convex/server`.
- Server helpers (auto-imported in Nitro and exported from `#convex/server`): `useConvexServer`, `serverConvexQuery`, `serverConvexMutation`, `serverConvexAction`, `getConvexToken`, `requireConvexAuth`, `toConvexH3Error`.
- The `convex:token` server hook, its context (`ConvexTokenContext`), and `event.context.$convexToken`.
- The Better Auth integration: the `<basePath>/convex/token` exchange and the `<basePath>/**` proxy route.
- Diagnostic **codes** (`NUXT_CONVEX_*`, `VUE_CONVEX_*`) and their documented levels and meaning. A code is never reused for a different problem.
- The types exported from `nuxt-convex` (`ModuleOptions`, `ConvexConfig`, `ConvexTokenContext` and friends).

## What a release number means

- **Patch**: bug fixes, docs, new diagnostics that only warn, internal changes.
- **Minor**: new exports, options, hooks or diagnostic codes; deprecations; raising a peer range upper bound; new optional behavior that is off by default.
- **Major**: removing or renaming anything covered; changing a default, a return shape or a type so valid code stops working or type-checking; removing a deprecated API; dropping a supported Node, Nuxt, Vue or `convex` version.

A bug fix that makes code throw which only worked by accident is a patch, and the changelog says so.

## Not covered

These can change in any release:

- `vue-convex/advanced` and `#convex/advanced` (`useConvexController`, `createConvexVueController`, `useConvexClient`, `useConvexHttpClient` and their types). They are an escape hatch over the internal runtime. We try not to break them, and we mention changes in the changelog, but they are not semver-protected.
- Anything not listed above: files under `dist/`, `runtime/`, `internal/`, generated `.nuxt/convex/*` files and the `#nuxt-convex/*` aliases.
- The error, warning and log **text**. Match on the diagnostic code, not the message. The text, the `fix` hint and the order of fields may change.
- The shape of the SSR payload and of `runtimeConfig.public.convex` beyond the keys documented as overridable.
- The Nuxt DevTools tab and the scaffolded `convex/_hub/storage.ts` content. Scaffolds are written once; we never rewrite your copy.
- The docs site layout and URLs, except `/errors/<code>` pages, which stay.
- Experimental features.

## Experimental features

A feature that may still change is marked **Experimental** in its docs page and in the `@experimental` JSDoc tag on its export. For module options, it lives under `convex.experimental` so that opting in is explicit. Experimental features can change or be removed in a minor release; the changelog says so. When one is promoted, it moves to the covered surface in a minor release and the old location keeps working as a deprecated alias.

Nothing is experimental today.

## Supported versions

| Dependency       | `vue-convex`                                  | `nuxt-convex`       |
| ---------------- | --------------------------------------------- | ------------------- |
| `convex`         | `>=1.0.0`                                     | `>=1.25.0`          |
| `vue`            | `^3.5.0`                                      | `^3.5.0`            |
| `nuxt`           | none                                          | `>=4.6.0`           |
| `@convex-dev/r2` | none                                          | `>=0.9.1`, optional |
| Node.js          | no `engines` field; CI and releases run on 24 | same                |

We test against the versions in `pnpm-workspace.yaml`. Dropping a version from a range is a major change. We support the Node versions Nuxt supports; dropping one that Nuxt still supports is a major change.

### Upstream breaking changes

- A breaking change in `convex`, Nuxt, Vue or an auth provider (Better Auth, Auth0, WorkOS) **does not** bump our major by itself.
- It bumps our major only when the fix changes our covered surface: a signature, option, default or type we expose.
- Otherwise we fix it in a patch or minor. If the old upstream version can no longer work with the fix, we narrow the range in a major.
- `@nuxtjs/better-auth`, `@convex-dev/better-auth` and other integrations are not peer dependencies. We document the versions we test in the integration page. Supporting a new major of one of them is a minor release.

## Deprecation

- A deprecated API keeps working for at least one minor release and at least 90 days, and is removed only in a major.
- It is announced three ways: a `D`-level diagnostic (for example `NUXT_CONVEX_D0001`) printed once at build or run time, an `@deprecated` JSDoc tag pointing to the replacement, and a note on its docs page with the migration.
- Each deprecation has an `/errors/<code>` page. The changelog lists it in the release that introduced it and in the one that removed it.

Currently deprecated: `convex.server` (use `convex.ssr`), `NUXT_CONVEX_D0001`.
