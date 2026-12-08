import type { MockRealtimeClient } from './helpers/runtimeHarness'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { createHarness, emitAuthState, getLastRealtimeClient, queryRef, resetClients, secondQueryRef } from './helpers/runtimeHarness'

const { useConvexAuth, useConvexQueries, useConvexQuery } = await import('../src/index')

const url = 'https://test.convex.cloud'

/** Mounts a consumer in its own scope, like a page component that navigation unmounts. */
function mount<T>(harness: ReturnType<typeof createHarness>, factory: () => T): { state: T, unmount: () => void } {
  const scope = effectScope(true)
  const state = scope.run(() => harness.app.runWithContext(factory))!
  return { state, unmount: () => scope.stop() }
}

/** Like the real client: a result stays readable while any subscription to it is open. */
function cacheWhileSubscribed(client: MockRealtimeClient, results: Record<string, unknown>): void {
  client.client.localQueryResult.mockImplementation((name: string) =>
    client.listeners.some(listener => listener.name === name) ? results[name] : undefined)
}

describe('keepAlive', () => {
  beforeEach(() => {
    resetClients()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('is off by default: unmounting unsubscribes at once', () => {
    const harness = createHarness({ options: { url } })
    const client = getLastRealtimeClient()
    const page = mount(harness, () => useConvexQuery(queryRef, { userId: '1' }))

    page.unmount()
    expect(client.listeners).toHaveLength(0)
  })

  it('holds the subscription, so a consumer mounting in the window starts with success', () => {
    const harness = createHarness({ options: { url, keepAlive: 1000 } })
    const client = getLastRealtimeClient()
    cacheWhileSubscribed(client, { 'tasks:list': [{ _id: 'task-1' }] })

    const first = mount(harness, () => useConvexQuery(queryRef, { userId: '1' }))
    client.listeners[0]!.onResult([{ _id: 'task-1' }])
    first.unmount()

    vi.advanceTimersByTime(999)
    expect(client.listeners).toHaveLength(1)

    const second = mount(harness, () => useConvexQuery(queryRef, { userId: '1' }))
    expect(second.state.status.value).toBe('success')
    expect(second.state.data.value).toEqual([{ _id: 'task-1' }])

    // The held subscription is released on schedule; the new consumer keeps its own.
    vi.advanceTimersByTime(1)
    expect(client.listeners).toHaveLength(1)
    second.unmount()
    vi.advanceTimersByTime(1000)
    expect(client.listeners).toHaveLength(0)
  })

  it('releases after the window, so a later consumer starts pending', () => {
    const harness = createHarness({ options: { url, keepAlive: 1000 } })
    const client = getLastRealtimeClient()
    cacheWhileSubscribed(client, { 'tasks:list': [{ _id: 'task-1' }] })

    mount(harness, () => useConvexQuery(queryRef, { userId: '1' })).unmount()
    vi.advanceTimersByTime(1000)
    expect(client.listeners).toHaveLength(0)

    const later = mount(harness, () => useConvexQuery(queryRef, { userId: '1' }))
    expect(later.state.status.value).toBe('pending')
  })

  it('lets each query override the plugin option', () => {
    const harness = createHarness({ options: { url, keepAlive: 1000 } })
    const client = getLastRealtimeClient()

    mount(harness, () => useConvexQuery(queryRef, { userId: '1' }, { keepAlive: false })).unmount()
    expect(client.listeners).toHaveLength(0)

    mount(harness, () => useConvexQuery(queryRef, { userId: '1' }, { keepAlive: 5000 })).unmount()
    vi.advanceTimersByTime(1000)
    expect(client.listeners).toHaveLength(1)
    vi.advanceTimersByTime(4000)
    expect(client.listeners).toHaveLength(0)
  })

  it('holds every subscription of useConvexQueries', () => {
    const harness = createHarness({ options: { url } })
    const client = getLastRealtimeClient()
    const queries = { list: { query: queryRef, args: { userId: '1' } }, detail: { query: secondQueryRef, args: { id: 'a' } } }

    mount(harness, () => useConvexQueries(queries, { keepAlive: 500 })).unmount()
    expect(client.listeners).toHaveLength(2)
    vi.advanceTimersByTime(500)
    expect(client.listeners).toHaveLength(0)
  })

  it.each(['sign-out', 'session replacement', 'auth loss'] as const)('does not replay the old identity’s cache after %s', async (transition) => {
    const harness = createHarness({ options: { url } })
    const auth = mount(harness, () => useConvexAuth({ fetchToken: async () => 'first-token' }))
    const client = getLastRealtimeClient()
    emitAuthState(client, true)
    const args = { userId: '1' }
    const queries = { list: { query: queryRef, args } }
    const previousResult = [{ _id: 'private-task' }]
    mount(harness, () => useConvexQueries(queries, { keepAlive: 1000 })).unmount()
    expect(client.listeners).toHaveLength(1)

    client.client.localQueryResult.mockReturnValue(previousResult)
    const subscribe = client.onUpdate.getMockImplementation()!
    client.onUpdate.mockImplementation((query, queryArgs, onResult, onError) => {
      setTimeout(() => onResult(previousResult), 0)
      return subscribe(query, queryArgs, onResult, onError)
    })

    if (transition === 'auth loss') {
      emitAuthState(client, false)
    }
    else {
      auth.unmount()
      if (transition === 'session replacement')
        mount(harness, () => useConvexAuth({ fetchToken: async () => 'second-token' }))
    }

    const single = mount(harness, () => useConvexQuery(queryRef, args))
    const batch = mount(harness, () => useConvexQueries(queries))
    const settled = vi.fn()
    const ready = single.state.then(settled)
    await vi.advanceTimersByTimeAsync(0)

    expect(getLastRealtimeClient()).not.toBe(client)
    expect(client.close).toHaveBeenCalledOnce()
    expect(client.listeners).toHaveLength(0)
    expect(vi.getTimerCount()).toBe(0)
    expect(single.state.status.value).toBe('pending')
    expect(single.state.data.value).toBeUndefined()
    expect(batch.state.data.value.list).toBeUndefined()
    expect(settled).not.toHaveBeenCalled()

    const nextResult = [{ _id: 'current-task' }]
    for (const listener of getLastRealtimeClient().listeners)
      listener.onResult(nextResult)
    await ready
    expect(single.state.data.value).toEqual(nextResult)
    expect(batch.state.data.value.list).toEqual(nextResult)
  })

  it('does not schedule releases when scopes dispose after disconnect', () => {
    const harness = createHarness({ options: { url, keepAlive: 60_000 } })
    const client = getLastRealtimeClient()
    const args = { userId: '1' }
    const single = mount(harness, () => useConvexQuery(queryRef, args))
    const batch = mount(harness, () => useConvexQueries({ list: { query: queryRef, args } }))

    harness.controller.disconnect()
    single.unmount()
    batch.unmount()

    expect(client.listeners).toHaveLength(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('releases held subscriptions when the controller disconnects', () => {
    const harness = createHarness({ options: { url, keepAlive: 60_000 } })
    const client = getLastRealtimeClient()

    mount(harness, () => useConvexQuery(queryRef, { userId: '1' })).unmount()
    harness.controller.disconnect()

    expect(client.listeners).toHaveLength(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('releases held subscriptions on the old client when the client is swapped', () => {
    const harness = createHarness({ options: { url, keepAlive: 60_000 } })
    const client = getLastRealtimeClient()

    mount(harness, () => useConvexQuery(queryRef, { userId: '1' })).unmount()
    harness.controller.reconfigure({ url: 'https://other.convex.cloud' })

    expect(client.listeners).toHaveLength(0)
    expect(client.close).toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })
})
