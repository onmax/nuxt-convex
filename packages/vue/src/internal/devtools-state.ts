import type { ConnectionState } from 'convex/browser'
import type { QueryRecord } from './registry'
import type { ConvexAuthState, ConvexControllerStatus } from './runtime'
import { isConvexError } from './hydration'

/** What the inspector shows, read from the runtime context in one go. */
export interface ConvexDevtoolsSnapshot {
  status: ConvexControllerStatus
  url: string | undefined
  connection: ConnectionState | undefined
  auth: ConvexAuthState & {
    /** `iss` claim of the current token */
    provider?: string
    /** `exp` claim of the current token, in milliseconds */
    tokenExpiresAt?: number
  }
  queries: QueryRecord[]
}

// Structurally the same as @vue/devtools-api's inspector types, so this file doesn't import it.
export interface InspectorTag { label: string, textColor: number, backgroundColor: number, tooltip?: string }
export interface InspectorNode { id: string, label: string, tags?: InspectorTag[], children?: InspectorNode[] }
export type InspectorState = Record<string, Array<{ key: string, value: unknown, editable: false }>>

export const CONNECTION_NODE = 'connection'
export const AUTH_NODE = 'auth'
export const QUERIES_NODE = 'queries'
const QUERY_NODE_PREFIX = 'query:'

const WHITE = 0xFFFFFF
const GREEN = 0x16A34A
const RED = 0xDC2626
const AMBER = 0xD97706
const GRAY = 0x6B7280
const BLUE = 0x2563EB

function tag(label: string, backgroundColor: number, tooltip?: string): InspectorTag {
  return { label, textColor: WHITE, backgroundColor, ...(tooltip && { tooltip }) }
}

const QUERY_STATUS_COLORS: Record<QueryRecord['status'], number> = { pending: AMBER, success: GREEN, error: RED }

function connectionTag(snapshot: ConvexDevtoolsSnapshot): InspectorTag {
  if (snapshot.status === 'disconnected')
    return tag('disconnected', GRAY)
  return snapshot.connection?.isWebSocketConnected ? tag('online', GREEN) : tag('connecting', AMBER)
}

function authTag(auth: ConvexDevtoolsSnapshot['auth']): InspectorTag {
  if (auth.isLoading)
    return tag('loading', AMBER)
  return auth.isAuthenticated ? tag('signed in', GREEN) : tag('anonymous', GRAY)
}

function queryTags(record: QueryRecord): InspectorTag[] {
  const tags = [tag(record.status, QUERY_STATUS_COLORS[record.status])]
  if (record.consumers !== 1)
    tags.push(tag(`×${record.consumers}`, BLUE, 'Mounted consumers'))
  if (record.held > 0)
    tags.push(tag('kept alive', GRAY, 'Held open by keepAlive after its consumers unmounted'))
  return tags
}

export function buildInspectorTree(snapshot: ConvexDevtoolsSnapshot, filter = ''): InspectorNode[] {
  const needle = filter.trim().toLowerCase()
  const queries = snapshot.queries
    .filter(record => !needle || record.name.toLowerCase().includes(needle))
    .map(record => ({ id: QUERY_NODE_PREFIX + record.key, label: record.name, tags: queryTags(record) }))

  return [
    { id: CONNECTION_NODE, label: 'Connection', tags: [connectionTag(snapshot)] },
    { id: AUTH_NODE, label: 'Auth', tags: [authTag(snapshot.auth)] },
    { id: QUERIES_NODE, label: 'Queries', tags: [tag(String(snapshot.queries.length), BLUE)], children: queries },
  ]
}

const field = (key: string, value: unknown): InspectorState[string][number] => ({ key, value, editable: false })
const time = (ms: number | undefined): string | undefined => ms === undefined ? undefined : new Date(ms).toISOString()

export function buildInspectorState(snapshot: ConvexDevtoolsSnapshot, nodeId: string): InspectorState | undefined {
  if (nodeId === CONNECTION_NODE) {
    const connection = snapshot.connection
    return {
      Controller: [field('status', snapshot.status), field('url', snapshot.url)],
      ...(connection && {
        WebSocket: Object.entries(connection).map(([key, value]) => field(key, value instanceof Date ? value.toISOString() : value)),
      }),
    }
  }

  if (nodeId === AUTH_NODE) {
    const { isLoading, isAuthenticated, provider, tokenExpiresAt } = snapshot.auth
    return {
      Auth: [
        field('isLoading', isLoading),
        field('isAuthenticated', isAuthenticated),
        field('provider', provider),
        field('tokenExpiresAt', time(tokenExpiresAt)),
      ],
    }
  }

  if (nodeId === QUERIES_NODE) {
    const count = (status: QueryRecord['status']): number => snapshot.queries.filter(record => record.status === status).length
    return {
      Queries: [
        field('subscribed', snapshot.queries.length),
        field('pending', count('pending')),
        field('error', count('error')),
        field('kept alive', snapshot.queries.filter(record => record.consumers === 0).length),
      ],
    }
  }

  if (nodeId.startsWith(QUERY_NODE_PREFIX)) {
    const record = snapshot.queries.find(query => QUERY_NODE_PREFIX + query.key === nodeId)
    if (!record)
      return undefined
    return {
      Query: [
        field('function', record.name),
        field('args', record.args),
        field('status', record.status),
        field('consumers', record.consumers),
        field('heldByKeepAlive', record.held > 0),
        field('lastUpdate', time(record.updatedAt)),
      ],
      ...(record.error
        ? { Error: [field('message', record.error.message), ...(isConvexError(record.error) ? [field('data', record.error.data)] : [])] }
        : { Result: [field('data', record.data)] }),
    }
  }

  return undefined
}
