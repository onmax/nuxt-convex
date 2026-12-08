import type { App } from 'vue'
import type { ConvexDevtoolsSnapshot } from './devtools-state'
import type { ConvexRuntimeContext } from './runtime'
import { setupDevtoolsPlugin } from '@vue/devtools-api'
import { watch } from 'vue'
import { buildInspectorState, buildInspectorTree } from './devtools-state'

let nextInspectorId = 0

export function readDevtoolsSnapshot(context: ConvexRuntimeContext): ConvexDevtoolsSnapshot {
  const current = context.clientRef.value
  const client = current?.disabled ? undefined : current
  // Only the issuer and expiry leave the token; the JWT itself is never shown.
  const claims = client?.client.getCurrentAuthClaims?.()?.decoded
  return {
    status: context.statusRef.value,
    url: context.optionsRef.value.url,
    connection: client?.connectionState?.(),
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
  const inspectorId = `vue-convex:${++nextInspectorId}`
  setupDevtoolsPlugin({
    id: inspectorId,
    label: 'Convex',
    packageName: 'vue-convex',
    homepage: 'https://nuxt-convex.onmax.me',
    app,
  }, (api) => {
    api.addInspector({
      id: inspectorId,
      label: 'Convex',
      icon: 'cloud_sync',
      treeFilterPlaceholder: 'Filter queries',
    })

    api.on.getInspectorTree((payload) => {
      if (payload.app === app && payload.inspectorId === inspectorId)
        payload.rootNodes = buildInspectorTree(readDevtoolsSnapshot(context), payload.filter)
    })
    api.on.getInspectorState((payload) => {
      if (payload.app !== app || payload.inspectorId !== inspectorId)
        return
      const state = buildInspectorState(readDevtoolsSnapshot(context), payload.nodeId)
      if (state)
        payload.state = state
    })

    let timer: ReturnType<typeof setTimeout> | undefined
    const refresh = (): void => {
      if (timer !== undefined)
        return
      // Batch bursts of query updates into one refresh.
      timer = setTimeout(() => {
        timer = undefined
        api.sendInspectorTree(inspectorId)
        api.sendInspectorState(inspectorId)
      }, 100)
    }

    const stopRegistry = context.registry.onChange(refresh)
    const stopWatch = watch(
      [context.statusRef, context.authStateRef, context.clientRef],
      ([, , client], _, onCleanup) => {
        refresh()
        if (client && !client.disabled && typeof client.subscribeToConnectionState === 'function')
          onCleanup(client.subscribeToConnectionState(refresh))
      },
      { immediate: true },
    )
    app.onUnmount(() => {
      stopRegistry()
      stopWatch()
      clearTimeout(timer)
    })
  })
}
