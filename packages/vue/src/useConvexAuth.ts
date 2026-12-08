import type { AuthTokenFetcher } from 'convex/browser'
import type { ComputedRef } from 'vue'
import { computed } from 'vue'
import { bindConvexAuth, tokenSource } from './internal/auth'
import { useConvexRuntimeContext } from './internal/useConvexRuntimeContext'

export interface UseConvexAuthOptions {
  fetchToken?: AuthTokenFetcher
}

export interface UseConvexAuthReturn {
  isLoading: ComputedRef<boolean>
  isAuthenticated: ComputedRef<boolean>
}

/**
 * Reads the Convex auth state. Pass `fetchToken` once (usually in a plugin) to
 * authenticate the realtime client; disposing that scope signs the client out.
 */
export function useConvexAuth(options?: UseConvexAuthOptions): UseConvexAuthReturn {
  const context = useConvexRuntimeContext()
  if (options?.fetchToken && !context.isServer)
    bindConvexAuth(context, tokenSource(options.fetchToken))

  return {
    isLoading: computed(() => context.authStateRef.value.isLoading),
    isAuthenticated: computed(() => context.authStateRef.value.isAuthenticated),
  }
}
