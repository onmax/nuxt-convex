import type { ConvexClientOptions } from 'convex/browser'
import type { ConvexPublicRuntimeConfig } from '../internal/runtime-config'

type SerializableClientOption
  = | 'verbose'
    | 'unsavedChangesWarning'
    | 'skipConvexDeploymentUrlCheck'
    | 'authRefreshTokenLeewaySeconds'
    | 'expectAuth'
    | 'reportDebugInfoToConvex'
    | 'initialAuthTokenReuse'

/** The JSON-serializable `ConvexClient` options. They travel through `runtimeConfig`. */
export type ConvexClientConfig = Pick<ConvexClientOptions, SerializableClientOption> & {
  /** `false` silences the client's console logging */
  logger?: boolean
}

export interface ConvexAuthConfig {
  /**
   * Built-in token provider used for SSR, the server helpers and the browser client.
   * `'better-auth'` exchanges the Better Auth session cookie for a Convex JWT (`@convex-dev/better-auth`).
   * `'clerk'` asks the Clerk session (`@clerk/nuxt`) for a Convex JWT.
   * `'convex-auth'` keeps a Convex Auth (`@convex-dev/auth`) session in httpOnly cookies.
   * With `false`, supply tokens through the `convex:token` server hook.
   * @default 'better-auth' when `@nuxtjs/better-auth` is installed, else 'clerk' when `@clerk/nuxt` is, otherwise `false`
   */
  provider?: 'better-auth' | 'clerk' | 'convex-auth' | false
  /**
   * Auth base path. Better Auth's Convex token is read from `<basePath>/convex/token`;
   * Convex Auth's routes are `<basePath>/signin`, `<basePath>/refresh` and `<basePath>/signout`.
   * @default '/api/auth'
   */
  basePath?: string
  /**
   * Convex Auth only: the sign-in functions `<basePath>/signin` may call, as Convex function names
   * such as `'auth:signInWithUsernamePassword'`. Any other function is refused.
   */
  signIn?: string[]
  /** Additional trusted origins for Convex Auth POSTs, such as the public origin behind a reverse proxy. */
  allowedOrigins?: string[]
  /**
   * Proxy `<basePath>/**` to the Convex site URL, where Better Auth runs as a Convex component.
   * @default true with the better-auth provider, unless `@nuxtjs/better-auth` runs its own server (`auth.clientOnly: false`)
   */
  proxy?: boolean
  /**
   * Clerk JWT template the Convex token is issued from. Skipped when Clerk's Convex integration already issues session tokens for Convex.
   * @default 'convex'
   */
  jwtTemplate?: string
}

export interface ConvexConfig {
  /**
   * Convex deployment URL.
   * Falls back to `CONVEX_URL`, `NUXT_PUBLIC_CONVEX_URL` or `VITE_CONVEX_URL`, then `.env.local` in development.
   * `NUXT_PUBLIC_CONVEX_URL` overrides it at runtime.
   */
  url?: string
  /**
   * Convex HTTP actions URL (`https://<name>.convex.site`).
   * Falls back to `CONVEX_SITE_URL`, then is derived from `url`. `NUXT_PUBLIC_CONVEX_SITE_URL` overrides it at runtime.
   */
  siteUrl?: string
  /** Convex source directory. Relative paths are discovered across Nuxt layers. */
  dir?: string
  /**
   * Run queries during SSR by default
   * @default true
   */
  ssr?: boolean
  /** @deprecated Use `ssr` */
  server?: boolean
  /** Enable file storage integration. When true, scaffolds convex/_hub/storage.ts */
  storage?: boolean
  /** Enable Cloudflare R2 integration */
  r2?: boolean
  /**
   * Milliseconds to keep a query subscribed after its last component unmounts, so navigating back
   * renders the cached result without a pending state. Held queries keep running on the server.
   * Each query can override it with its `keepAlive` option.
   * @default false
   */
  keepAlive?: number | false
  /** Options passed to the browser `ConvexClient` */
  clientOptions?: ConvexClientConfig
  /** Authentication integration. `false` disables the built-in provider, proxy and client plugin. */
  auth?: boolean | ConvexAuthConfig
  /**
   * With `nuxt-security` 2.7.0 or later, add the Convex origins to its Content-Security-Policy
   * (`connect-src`, and `img-src` / `media-src` with `storage`). `false` leaves the policy untouched.
   * @default true
   */
  csp?: boolean
  /**
   * Add a Convex tab to Nuxt DevTools
   * @default true
   */
  devtools?: boolean
}

export type { ConvexPublicRuntimeConfig }

export type ResolvedConvexAuthConfig = ConvexPublicRuntimeConfig['auth']
