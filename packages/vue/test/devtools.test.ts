import type { ConvexDevtoolsSnapshot } from '../src/internal/devtools-state'
import type { QueryRecord } from '../src/internal/registry'
import type { ConvexRuntimeContext } from '../src/internal/runtime'
import { ConvexError } from 'convex/values'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, inject, nextTick } from 'vue'
import { buildInspectorState, buildInspectorTree } from '../src/internal/devtools-state'
import { createHarness, emitConnectionState, getLastRealtimeClient, queryRef, resetClients } from './helpers/runtimeHarness'

const devtools = vi.hoisted(() => ({ setupDevtoolsPlugin: vi.fn() }))
vi.mock('@vue/devtools-api', () => devtools)

const { useConvexQuery } = await import('../src/index')
const { CONVEX_VUE_KEY } = await import('../src/internal/runtime')
const { readDevtoolsSnapshot, setupConvexDevtools } = await import('../src/internal/devtools')

const url = 'https://test.convex.cloud'

function record(overrides: Partial<QueryRecord> = {}): QueryRecord {
  return { key: 'tasks:list|{}', name: 'tasks:list', args: {}, consumers: 1, held: 0, status: 'success', data: [1], updatedAt: 0, ...overrides }
}

function snapshot(overrides: Partial<ConvexDevtoolsSnapshot> = {}): ConvexDevtoolsSnapshot {
  return {
    status: 'connected',
    url,
    connection: undefined,
    auth: { isLoading: false, isAuthenticated: false },
    queries: [],
    ...overrides,
  }
}

describe('inspector tree', () => {
  it('has Connection, Auth and Queries nodes', () => {
    const tree = buildInspectorTree(snapshot({ queries: [record()] }))

    expect(tree.map(node => [node.id, node.label, node.tags?.[0]?.label])).toEqual([
      ['connection', 'Connection', 'connecting'],
      ['auth', 'Auth', 'anonymous'],
      ['queries', 'Queries', '1'],
    ])
    expect(tree[2]!.children).toEqual([{ id: 'query:tasks:list|{}', label: 'tasks:list', tags: [expect.objectContaining({ label: 'success' })] }])
  })

  it('tags shared and kept-alive queries', () => {
    const [, , queries] = buildInspectorTree(snapshot({ queries: [record({ consumers: 0, held: 1 }), record({ key: 'b', consumers: 3, status: 'pending' })] }))

    expect(queries!.children!.map(node => node.tags!.map(t => t.label))).toEqual([
      ['success', '×0', 'kept alive'],
      ['pending', '×3'],
    ])
  })

  it('filters queries by function name', () => {
    const queries = [record({ key: 'a', name: 'tasks:list' }), record({ key: 'b', name: 'users:me' })]
    expect(buildInspectorTree(snapshot({ queries }), 'USERS')[2]!.children!.map(node => node.label)).toEqual(['users:me'])
  })

  it('reflects the controller and auth state', () => {
    const online = buildInspectorTree(snapshot({ connection: { isWebSocketConnected: true } as ConvexDevtoolsSnapshot['connection'], auth: { isLoading: false, isAuthenticated: true } }))
    expect(online.map(node => node.tags?.[0]?.label).slice(0, 2)).toEqual(['online', 'signed in'])

    const offline = buildInspectorTree(snapshot({ status: 'disconnected', auth: { isLoading: true, isAuthenticated: false } }))
    expect(offline.map(node => node.tags?.[0]?.label).slice(0, 2)).toEqual(['disconnected', 'loading'])
  })
})

describe('inspector state', () => {
  it('shows the controller and every connectionState() field', () => {
    const since = new Date(0)
    const state = buildInspectorState(snapshot({
      connection: { isWebSocketConnected: true, connectionCount: 2, timeOfOldestInflightRequest: since } as ConvexDevtoolsSnapshot['connection'],
    }), 'connection')

    expect(state).toEqual({
      Controller: [{ key: 'status', value: 'connected', editable: false }, { key: 'url', value: url, editable: false }],
      WebSocket: [
        { key: 'isWebSocketConnected', value: true, editable: false },
        { key: 'connectionCount', value: 2, editable: false },
        { key: 'timeOfOldestInflightRequest', value: since.toISOString(), editable: false },
      ],
    })
  })

  it('shows auth claims without the token', () => {
    const state = buildInspectorState(snapshot({ auth: { isLoading: false, isAuthenticated: true, provider: 'https://auth.example', tokenExpiresAt: 1000 } }), 'auth')

    expect(state!.Auth!.map(({ key, value }) => [key, value])).toEqual([
      ['isLoading', false],
      ['isAuthenticated', true],
      ['provider', 'https://auth.example'],
      ['tokenExpiresAt', '1970-01-01T00:00:01.000Z'],
    ])
  })

  it('shows a query with its data, or its error', () => {
    const ok = buildInspectorState(snapshot({ queries: [record({ args: { userId: '1' }, consumers: 0, held: 1 })] }), 'query:tasks:list|{}')
    expect(ok!.Query!.map(({ key, value }) => [key, value])).toEqual([
      ['function', 'tasks:list'],
      ['args', { userId: '1' }],
      ['status', 'success'],
      ['consumers', 0],
      ['heldByKeepAlive', true],
      ['lastUpdate', '1970-01-01T00:00:00.000Z'],
    ])
    expect(ok!.Result).toEqual([{ key: 'data', value: [1], editable: false }])

    const failed = buildInspectorState(snapshot({ queries: [record({ status: 'error', data: undefined, error: new ConvexError({ code: 'NOT_FOUND' }) })] }), 'query:tasks:list|{}')
    expect(failed!.Error!.map(({ key, value }) => [key, value])).toEqual([['message', expect.any(String)], ['data', { code: 'NOT_FOUND' }]])
    expect(failed).not.toHaveProperty('Result')
  })

  it('returns nothing for unknown nodes', () => {
    expect(buildInspectorState(snapshot(), 'query:gone')).toBeUndefined()
    expect(buildInspectorState(snapshot(), 'other')).toBeUndefined()
  })
})

describe('subscription registry', () => {
  beforeEach(() => {
    resetClients()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  function setup(keepAlive?: number): { harness: ReturnType<typeof createHarness>, context: ConvexRuntimeContext, mount: () => () => void } {
    const harness = createHarness({ options: { url, keepAlive } })
    const context = harness.app.runWithContext(() => inject(CONVEX_VUE_KEY)!)
    const mount = (): (() => void) => {
      const scope = effectScope(true)
      scope.run(() => harness.app.runWithContext(() => useConvexQuery(queryRef, { userId: '1' })))
      return () => scope.stop()
    }
    return { harness, context, mount }
  }

  it('counts consumers, records results and marks kept-alive queries', () => {
    const { context, mount } = setup(1000)
    const client = getLastRealtimeClient()
    const unmountFirst = mount()
    const unmountSecond = mount()

    const [query] = readDevtoolsSnapshot(context).queries
    expect(query).toMatchObject({ name: 'tasks:list', args: { userId: '1' }, consumers: 2, held: 0, status: 'pending' })

    client.listeners[0]!.onResult([{ _id: 'a' }])
    expect(query).toMatchObject({ status: 'success', data: [{ _id: 'a' }], updatedAt: expect.any(Number) })

    unmountFirst()
    unmountSecond()
    expect(query).toMatchObject({ consumers: 0, held: 2 })
    vi.advanceTimersByTime(1000)
    expect(readDevtoolsSnapshot(context).queries).toEqual([])
  })

  it('drops a query as soon as its last consumer unmounts without keepAlive', () => {
    const { context, mount } = setup()
    mount()()
    expect(context.registry.records.size).toBe(0)
  })

  it.each([0, 1000])('ignores late updates to a shared query after %i ms of keepAlive', (delay) => {
    const { context, mount } = setup(delay)
    const client = getLastRealtimeClient()
    const first = mount()
    const second = mount()
    const old = client.listeners[0]!
    first()
    if (delay) {
      old.onResult('held')
      expect(readDevtoolsSnapshot(context).queries[0]?.data).toBe('held')
      vi.advanceTimersByTime(delay)
    }
    expect(client.listeners).toHaveLength(1)
    client.listeners[0]!.onResult('current')
    const changed = vi.fn()
    const off = context.registry.onChange(changed)
    old.onResult('late')
    old.onError(new Error('late'))
    expect(readDevtoolsSnapshot(context).queries[0]).toMatchObject({ status: 'success', data: 'current', consumers: 1 })
    expect(changed).not.toHaveBeenCalled()
    off()
    second()
    context.registry.flushHeld()
    expect(client.listeners).toHaveLength(0)
  })

  it('starts fresh for an already mounted query when the deployment changes', async () => {
    const { harness, context, mount } = setup(1000)
    const unmount = mount()
    const oldClient = getLastRealtimeClient()
    const oldListener = oldClient.listeners[0]!
    oldListener.onResult([{ _id: 'old' }])
    expect(readDevtoolsSnapshot(context).queries[0]).toMatchObject({ status: 'success' })

    harness.controller.reconfigure({ url: 'https://other.convex.cloud' })
    expect(readDevtoolsSnapshot(context).queries).toEqual([])
    await nextTick()
    oldListener.onResult([{ _id: 'late' }])

    const { queries, url: deployment } = readDevtoolsSnapshot(context)
    expect(deployment).toBe('https://other.convex.cloud')
    expect(queries).toHaveLength(1)
    expect(queries[0]).toMatchObject({ consumers: 1, held: 0, status: 'pending' })
    expect(queries[0]!.data).toBeUndefined()
    getLastRealtimeClient().listeners[0]!.onResult([{ _id: 'new' }])
    expect(queries[0]).toMatchObject({ status: 'success', data: [{ _id: 'new' }] })
    unmount()
  })

  it('reads auth claims but never the token', () => {
    const { context } = setup()
    const client = getLastRealtimeClient()
    client.client.getCurrentAuthClaims.mockReturnValue({ token: 'secret.jwt.value', decoded: { iss: 'https://auth.example', exp: 2 } })

    const { auth } = readDevtoolsSnapshot(context)
    expect(auth).toEqual({ isLoading: false, isAuthenticated: false, provider: 'https://auth.example', tokenExpiresAt: 2000 })
    expect(JSON.stringify(readDevtoolsSnapshot(context))).not.toContain('secret.jwt.value')
  })

  function mockInspectorApi(): {
    addInspector: ReturnType<typeof vi.fn>
    on: { getInspectorTree: ReturnType<typeof vi.fn>, getInspectorState: ReturnType<typeof vi.fn> }
    sendInspectorTree: ReturnType<typeof vi.fn>
    sendInspectorState: ReturnType<typeof vi.fn>
  } {
    const api = {
      addInspector: vi.fn(),
      on: { getInspectorTree: vi.fn(), getInspectorState: vi.fn() },
      sendInspectorTree: vi.fn(),
      sendInspectorState: vi.fn(),
    }
    devtools.setupDevtoolsPlugin.mockImplementation((_descriptor, setupFn) => setupFn(api))
    return api
  }

  it.each(['legacy', 'disabled'])('keeps the inspector usable with a %s SDK client', (kind) => {
    const { harness, context } = setup()
    const client = getLastRealtimeClient()
    if (kind === 'disabled') {
      Object.defineProperty(client, 'disabled', { value: true })
      Object.defineProperty(client, 'client', {
        get() {
          throw new Error('Client is disabled')
        },
      })
      client.connectionState.mockImplementation(() => {
        throw new Error('Client is disabled')
      })
    }
    else {
      Object.defineProperty(client.client, 'getCurrentAuthClaims', { value: undefined })
      Object.defineProperty(client, 'connectionState', { value: undefined })
      Object.defineProperty(client, 'subscribeToConnectionState', { value: undefined })
    }
    const api = mockInspectorApi()
    setupConvexDevtools(harness.app, context)

    const inspectorId = api.addInspector.mock.calls[0]![0].id
    const payload = { app: harness.app, inspectorId, nodeId: 'connection', state: undefined }
    api.on.getInspectorState.mock.calls[0]![0](payload)
    expect(payload.state).toMatchObject({ Controller: expect.any(Array) })
    expect(payload.state).not.toHaveProperty('WebSocket')
    expect(client.connectionListeners).toHaveLength(0)
  })

  it('refreshes auth metadata on an SDK transition without a connection change', () => {
    const { harness, context } = setup()
    const api = mockInspectorApi()
    const client = getLastRealtimeClient()
    const unsubscribe = vi.fn()
    const addOnTransitionHandler = vi.fn<(_callback: () => void) => () => void>(() => unsubscribe)
    Object.assign(client.client, { addOnTransitionHandler })
    client.client.getCurrentAuthClaims.mockReturnValue({ decoded: { exp: 2 } })
    setupConvexDevtools(harness.app, context)
    vi.advanceTimersByTime(100)
    api.sendInspectorState.mockClear()

    const transition = addOnTransitionHandler.mock.calls[0]![0]
    transition()
    vi.advanceTimersByTime(100)
    expect(api.sendInspectorState).not.toHaveBeenCalled()

    client.client.getCurrentAuthClaims.mockReturnValue({ decoded: { exp: 3 } })
    transition()
    vi.advanceTimersByTime(100)
    expect(api.sendInspectorState).toHaveBeenCalledWith(api.addInspector.mock.calls[0]![0].id)
    expect(readDevtoolsSnapshot(context).auth.tokenExpiresAt).toBe(3000)
  })

  it('registers distinct app inspectors and refreshes only its own inspector', () => {
    const { harness, context, mount } = setup()
    const api = mockInspectorApi()
    setupConvexDevtools(harness.app, context)

    const inspectorId = api.addInspector.mock.calls[0]![0].id
    expect(api.addInspector).toHaveBeenCalledWith(expect.objectContaining({ label: 'Convex' }))
    const payload = { app: harness.app, inspectorId, filter: '', rootNodes: [] as unknown[] }
    const client = getLastRealtimeClient()
    mount()
    api.on.getInspectorTree.mock.calls[0]![0](payload)
    expect(payload.rootNodes).toHaveLength(3)

    vi.advanceTimersByTime(100)
    api.sendInspectorTree.mockClear()
    const other = setup()
    const otherApi = mockInspectorApi()
    setupConvexDevtools(other.harness.app, other.context)
    expect(otherApi.addInspector.mock.calls[0]![0].id).not.toBe(inspectorId)
    const foreign = { ...payload, app: other.harness.app, rootNodes: [] }
    api.on.getInspectorTree.mock.calls[0]![0](foreign)
    expect(foreign.rootNodes).toEqual([])

    emitConnectionState(client, { isWebSocketConnected: true })
    vi.advanceTimersByTime(100)
    expect(api.sendInspectorTree).toHaveBeenCalledTimes(1)
    expect(api.sendInspectorTree).toHaveBeenCalledWith(inspectorId)
  })
})
