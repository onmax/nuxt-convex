import type { ClerkGetToken } from '../../clerk/token'
import type { ConvexServerEvent } from './token'
import { clerkTokenOptions } from '../../clerk/token'

/** The part of `event.context.auth()` from `@clerk/nuxt`'s server middleware this reads */
interface ClerkAuthObject {
  userId?: string | null
  sessionClaims?: unknown
  getToken: ClerkGetToken
}

/** Asks the request's Clerk session for a Convex JWT */
export async function fetchClerkToken(event: ConvexServerEvent, template: string): Promise<string | null> {
  // SAFETY: `auth` is declared by @clerk/nuxt's type template; it's absent when its middleware is skipped.
  const auth = (event.context as { auth?: () => ClerkAuthObject }).auth
  if (typeof auth !== 'function')
    return null

  const state = auth()
  if (!state.userId)
    return null
  try {
    return await state.getToken(clerkTokenOptions(state.sessionClaims, template))
  }
  catch (error) {
    console.warn(`[nuxt-convex] Clerk could not issue a Convex token from the \`${template}\` JWT template. Rendering anonymously.`, error)
    return null
  }
}
