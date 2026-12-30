import type { ConvexClient } from 'convex/browser'
import type { FunctionReference } from 'convex/server'
import type { Value } from 'convex/values'
import type { QueryStatus } from './resource'
import { getFunctionName } from 'convex/server'

/** One query and args, shared by every consumer subscribed to it. */
export interface QueryRecord {
  key: string
  name: string
  args: Record<string, Value>
  /** Mounted consumers */
  consumers: number
  /** Subscriptions whose consumer unmounted, kept open by `keepAlive` */
  held: number
  status: Exclude<QueryStatus, 'idle'>
  data?: unknown
  error?: Error
  /** `Date.now()` of the last result or error */
  updatedAt?: number
}

/** Ends a subscription now, or after `keepAlive` milliseconds. */
export type ReleaseSubscription = (keepAlive?: number | false) => void

export interface SubscriptionRegistry {
  records: ReadonlyMap<string, QueryRecord>
  /** Subscribes through `client` and tracks the subscription until it is released. */
  subscribe: (
    client: ConvexClient,
    key: string,
    query: FunctionReference<'query'>,
    args: Record<string, Value>,
    onResult: (value: unknown) => void,
    onError: (error: Error) => void,
    keepAlive?: number | false,
  ) => ReleaseSubscription
  /** Ends held subscriptions now, e.g. before their client closes. */
  flushHeld: () => void
  /** Whether the client may still cache a keep-alive query. */
  hasRetainableQueries: (client: ConvexClient) => boolean
  /** Calls `listener` after every change. Returns a function that removes it. */
  onChange: (listener: () => void) => () => void
}

export function createSubscriptionRegistry(getClient: () => ConvexClient | undefined): SubscriptionRegistry {
  const clientRecords = new WeakMap<ConvexClient, Map<string, QueryRecord>>()
  const emptyRecords: ReadonlyMap<string, QueryRecord> = new Map()
  const retainableClients = new WeakSet<ConvexClient>()
  const listeners = new Set<() => void>()
  const held = new Map<() => void, ReturnType<typeof setTimeout>>()

  const notify = (): void => {
    for (const listener of listeners)
      listener()
  }

  const subscribe: SubscriptionRegistry['subscribe'] = (client, key, query, args, onResult, onError, keepAlive) => {
    const records = clientRecords.get(client) ?? new Map<string, QueryRecord>()
    clientRecords.set(client, records)
    let record = records.get(key)
    if (!record) {
      record = { key, name: getFunctionName(query), args, consumers: 0, held: 0, status: 'pending' }
      records.set(key, record)
    }
    const current = record
    current.consumers++
    if (keepAlive)
      retainableClients.add(client)

    const drop = (): void => {
      if (current.consumers === 0 && current.held === 0)
        records.delete(key)
      if (getClient() === client)
        notify()
    }

    let state: 'active' | 'held' | 'ended' = 'active'
    const isCurrent = (): boolean => state !== 'ended' && getClient() === client && records.get(key) === current
    let unsubscribe: () => void
    try {
      unsubscribe = client.onUpdate(
        query,
        args,
        (value) => {
          if (!isCurrent())
            return
          Object.assign(current, { status: 'success', data: value, error: undefined, updatedAt: Date.now() })
          notify()
          onResult(value)
        },
        (error) => {
          if (!isCurrent())
            return
          Object.assign(current, { status: 'error', data: undefined, error, updatedAt: Date.now() })
          notify()
          onError(error)
        },
      )
    }
    catch (error) {
      state = 'ended'
      current.consumers--
      drop()
      throw error
    }
    notify()

    return (delay) => {
      if (state !== 'active')
        return
      current.consumers--
      if (!delay || getClient() !== client) {
        state = 'ended'
        unsubscribe()
        drop()
        return
      }
      retainableClients.add(client)
      state = 'held'
      current.held++
      const end = (): void => {
        held.delete(end)
        current.held--
        state = 'ended'
        unsubscribe()
        drop()
      }
      held.set(end, setTimeout(end, delay))
      notify()
    }
  }

  return {
    get records() {
      const client = getClient()
      return (client && clientRecords.get(client)) ?? emptyRecords
    },
    subscribe,
    hasRetainableQueries: client => retainableClients.has(client),
    flushHeld() {
      for (const [end, timer] of held) {
        clearTimeout(timer)
        end()
      }
    },
    onChange(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
