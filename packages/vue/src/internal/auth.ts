import type { AuthTokenFetcher } from 'convex/browser'
import type { ConvexAuthState, ConvexRuntimeContext } from './runtime'
import { onScopeDispose, watch } from 'vue'
import { DISCONNECTED_AUTH_STATE } from './runtime'

/** Where the realtime client gets its identity: a token fetcher, and whether the provider has a session yet. */
export interface ConvexAuthSource {
  fetchToken: AuthTokenFetcher
  /** `isLoading` while the provider reads its session; with no session the client stays anonymous. */
  session: () => ConvexAuthState
}

const SIGNED_IN: ConvexAuthState = { isLoading: false, isAuthenticated: true }

/** A provider that always has a session: Convex alone decides, from what `fetchToken` returns. */
export function tokenSource(fetchToken: AuthTokenFetcher): ConvexAuthSource {
  return { fetchToken, session: () => SIGNED_IN }
}

/**
 * Authenticates the realtime client from `source` for the current scope, and keeps
 * `authStateRef` in sync. Disposing the scope signs the client out.
 */
export function bindConvexAuth(context: ConvexRuntimeContext, source: ConvexAuthSource): void {
  const { clientRef, authStateRef } = context
  // With an SSR snapshot, keep it until the client confirms, so hydrated UI doesn't flip to loading.
  let keepSnapshot = !!context.initialAuth

  watch(() => [clientRef.value, source.session().isLoading, source.session().isAuthenticated] as const, ([client, isLoading, hasSession], _, onCleanup) => {
    if (!client) {
      authStateRef.value = { ...DISCONNECTED_AUTH_STATE }
      return
    }
    if (!keepSnapshot)
      authStateRef.value = { isLoading: true, isAuthenticated: false }
    if (isLoading)
      return
    keepSnapshot = false
    if (!hasSession) {
      if (!client.disabled)
        client.client.clearAuth()
      authStateRef.value = { isLoading: false, isAuthenticated: false }
      return
    }

    let isActive = true
    client.setAuth(source.fetchToken, (isAuthenticated) => {
      if (isActive)
        authStateRef.value = { isLoading: false, isAuthenticated }
    })
    onCleanup(() => {
      isActive = false
    })
  }, { flush: 'sync', immediate: true })

  onScopeDispose(() => {
    const client = clientRef.value
    if (client && !client.disabled)
      client.client.clearAuth()
    authStateRef.value = { ...DISCONNECTED_AUTH_STATE }
  }, true)
}
