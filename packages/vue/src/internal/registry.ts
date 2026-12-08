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
  ) => ReleaseSubscription
  /** Ends held subscriptions now, e.g. before their client closes. */
  flushHeld: () => void
  /** Calls `listener` after every change. Returns a function that removes it. */
  onChange: (listener: () => void) => () => void
}

export function createSubscriptionRegistry(isServer: boolean): SubscriptionRegistry {
  const records = new Map<string, QueryRecord>()
  const listeners = new Set<() => void>()
  const held = new Map<() => void, ReturnType<typeof setTimeout>>()

  const notify = (): void => {
    for (const listener of listeners)
      listener()
  }

  const drop = (record: QueryRecord): void => {
    if (record.consumers === 0 && record.held === 0)
      records.delete(record.key)
    notify()
  }

  const subscribe: SubscriptionRegistry['subscribe'] = (client, key, query, args, onResult, onError) => {
    let record = records.get(key)
    if (!record) {
      record = { key, name: getFunctionName(query), args, consumers: 0, held: 0, status: 'pending' }
      records.set(key, record)
    }
    const current = record
    current.consumers++

    let unsubscribe: () => void
    try {
      unsubscribe = client.onUpdate(
        query,
        args,
        (value) => {
          Object.assign(current, { status: 'success', data: value, error: undefined, updatedAt: Date.now() })
          notify()
          onResult(value)
        },
        (error) => {
          Object.assign(current, { status: 'error', data: undefined, error, updatedAt: Date.now() })
          notify()
          onError(error)
        },
      )
    }
    catch (error) {
      current.consumers--
      drop(current)
      throw error
    }
    notify()

    let released = false
    return (keepAlive) => {
      if (released)
        return
      released = true
      current.consumers--
      if (!keepAlive || isServer) {
        unsubscribe()
        drop(current)
        return
      }
      current.held++
      const end = (): void => {
        held.delete(end)
        current.held--
        unsubscribe()
        drop(current)
      }
      held.set(end, setTimeout(end, keepAlive))
      notify()
    }
  }

  return {
    records,
    subscribe,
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
