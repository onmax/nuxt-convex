import { getConvexAuthToken } from '../internal/convex-auth'
import { setConvexCookieTokenProvider } from '../internal/token'

/** Makes the Convex Auth cookies the built-in token provider. An app's `convex:token` hook still runs first. */
export default function convexAuthPlugin(): void {
  setConvexCookieTokenProvider(getConvexAuthToken)
}
