import type { ObjectPlugin } from 'vue'
import type { ConvexVueAuthOptions } from './internal/convexAuth'
import { decodeAccessToken } from '@convex-dev/auth/ssr'
import { effectScope, watch } from 'vue'
import { bindConvexAuth } from './internal/auth'
import { CONVEX_AUTH_KEY, createConvexAuthSession } from './internal/convexAuth'
import { useConvexRuntimeContext } from './internal/useConvexRuntimeContext'

/**
 * Signs the Convex client in with Convex Auth (`@convex-dev/auth`). Install it after `convexVue`;
 * `useConvexAuth()` and the auth components then follow the Convex Auth session.
 */
export const convexVueAuth: ObjectPlugin<[options: ConvexVueAuthOptions]> = {
  install(app, options) {
    const context = app.runWithContext(() => useConvexRuntimeContext())
    const session = createConvexAuthSession(context, options)
    app.provide(CONVEX_AUTH_KEY, session)
    if (context.isServer)
      return

    const scope = effectScope(true)
    scope.run(() => {
      bindConvexAuth(context, {
        fetchToken: session.client.fetchAccessToken,
        session: () => session.state.value,
        sessionId: () => {
          const { token } = session.state.value
          return token ? decodeAccessToken(token).sub : null
        },
      })

      // Sign out as soon as the server revokes the session, not when the access token expires
      const isAuthenticated = options.api?.isAuthenticated
      if (isAuthenticated) {
        watch(() => context.authStateRef.value.isAuthenticated ? context.clientRef.value : undefined, (client, _, onCleanup) => {
          if (!client)
            return
          onCleanup(client.onUpdate(isAuthenticated, {}, (hasSession) => {
            if (hasSession === false)
              void session.client.signOut()
          }))
        }, { immediate: true })
      }
    })
    void session.start()
    app.onUnmount(() => {
      scope.stop()
      session.stop()
    })
  },
}
