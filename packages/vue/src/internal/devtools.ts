import type { App } from 'vue'
import type { ConvexDevtoolsSnapshot } from './devtools-state'
import type { ConvexRuntimeContext } from './runtime'
import { setupDevtoolsPlugin } from '@vue/devtools-api'
import { watch } from 'vue'
import { buildInspectorState, buildInspectorTree } from './devtools-state'

const INSPECTOR_ID = 'vue-convex'

export function readDevtoolsSnapshot(context: ConvexRuntimeContext): ConvexDevtoolsSnapshot {
  const client = context.clientRef.value
  // Only the issuer and expiry leave the token; the JWT itself is never shown.
  const claims = client?.client.getCurrentAuthClaims()?.decoded
  return {
    status: context.statusRef.value,
    url: context.optionsRef.value.url,
    connection: client?.connectionState(),
    auth: {
      ...context.authStateRef.value,
      provider: typeof claims?.iss === 'string' ? claims.iss : undefined,
      tokenExpiresAt: typeof claims?.exp === 'number' ? claims.exp * 1000 : undefined,
    },
    queries: [...context.registry.records.values()],
  }
}

/** Adds a "Convex" inspector to Vue DevTools. Development only: the plugin imports this lazily. */
export function setupConvexDevtools(app: App, context: ConvexRuntimeContext): void {
  setupDevtoolsPlugin({
    id: 'vue-convex',
    label: 'Convex',
    packageName: 'vue-convex',
    homepage: 'https://nuxt-convex.onmax.me',
    app,
  }, (api) => {
    api.addInspector({
      id: INSPECTOR_ID,
      label: 'Convex',
      icon: 'cloud_sync',
      treeFilterPlaceholder: 'Filter queries',
    })

    api.on.getInspectorTree((payload) => {
      if (payload.inspectorId === INSPECTOR_ID)
        payload.rootNodes = buildInspectorTree(readDevtoolsSnapshot(context), payload.filter)
    })
    api.on.getInspectorState((payload) => {
      if (payload.inspectorId !== INSPECTOR_ID)
        return
      const state = buildInspectorState(readDevtoolsSnapshot(context), payload.nodeId)
      if (state)
        payload.state = state
    })

    let scheduled = false
    const refresh = (): void => {
      if (scheduled)
        return
      scheduled = true
      // Batch bursts of query updates into one refresh.
      setTimeout(() => {
        scheduled = false
        api.sendInspectorTree(INSPECTOR_ID)
        api.sendInspectorState(INSPECTOR_ID)
      }, 100)
    }

    const stopRegistry = context.registry.onChange(refresh)
    const stopWatch = watch(
      [context.statusRef, context.authStateRef, context.clientRef],
      ([, , client], _, onCleanup) => {
        refresh()
        if (client)
          onCleanup(client.subscribeToConnectionState(refresh))
      },
      { immediate: true },
    )
    app.onUnmount(() => {
      stopRegistry()
      stopWatch()
    })
  })
}
