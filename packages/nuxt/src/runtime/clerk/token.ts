import type { AuthTokenFetcher } from 'convex/browser'

export interface ClerkGetTokenOptions {
  template?: string
  skipCache?: boolean
}

/** Clerk's `getToken`, as `useAuth()` in the browser and `event.context.auth()` on the server expose it */
export type ClerkGetToken = (options?: ClerkGetTokenOptions) => Promise<string | null>

/**
 * Clerk's native Convex integration issues session tokens with `aud: 'convex'`, which Convex accepts as they are.
 * Otherwise the token comes from the JWT template, as in `convex/react-clerk`.
 */
export function clerkTokenOptions(sessionClaims: unknown, template: string, skipCache?: boolean): ClerkGetTokenOptions {
  const forConvex = typeof sessionClaims === 'object' && sessionClaims !== null && 'aud' in sessionClaims && sessionClaims.aud === 'convex'
  const options: ClerkGetTokenOptions = forConvex ? {} : { template }
  if (skipCache)
    options.skipCache = true
  return options
}

export interface ClerkTokenFetcherOptions {
  template: string
  /** Resolves once Clerk has loaded */
  whenLoaded: () => Promise<void>
  getToken: () => ClerkGetToken
  getSessionClaims: () => unknown
}

/** A Convex `fetchToken` that asks the Clerk session for a Convex JWT */
export function createClerkTokenFetcher(options: ClerkTokenFetcherOptions): AuthTokenFetcher {
  return async ({ forceRefreshToken }) => {
    await options.whenLoaded()
    try {
      return await options.getToken()(clerkTokenOptions(options.getSessionClaims(), options.template, forceRefreshToken))
    }
    catch {
      // Clerk throws when the session is gone or the template doesn't exist
      return null
    }
  }
}
