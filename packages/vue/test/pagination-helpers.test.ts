import type { OptimisticLocalStore } from 'convex/browser'
import type { FunctionReference, PaginationOptions, PaginationResult } from 'convex/server'
import { describe, expect, it } from 'vitest'
import {
  insertAtBottomIfLoaded,
  insertAtPosition,
  insertAtTop,
  optimisticallyUpdateValueInPaginatedQuery,
} from '../src/index'

interface Task {
  id: string
  priority: number
  createdAt: number
  done?: boolean
}

type TasksQuery = FunctionReference<
  'query',
  'public',
  { team: string, paginationOpts: PaginationOptions },
  PaginationResult<Task>
>

const tasksQuery = {} as TasksQuery

interface StoredQuery {
  args: { team: string, paginationOpts: PaginationOptions & { id?: number } }
  value: PaginationResult<Task> | undefined
}

function createFakeLocalStore(initial: StoredQuery[]) {
  const entries = initial.map(entry => ({
    args: entry.args,
    value: entry.value,
  }))
  const writes: Array<{ args: StoredQuery['args'], value: PaginationResult<Task> | undefined }> = []

  const store = {
    getAllQueries() {
      return entries.map(entry => ({ args: entry.args, value: entry.value }))
    },
    setQuery(_query: unknown, args: StoredQuery['args'], value: PaginationResult<Task> | undefined) {
      writes.push({ args, value })
      const match = entries.find(entry => entry.args === args)
      if (match)
        match.value = value
    },
  } as unknown as OptimisticLocalStore

  return { store, entries, writes }
}

function pageResult(page: Task[], isDone: boolean, continueCursor = 'next'): PaginationResult<Task> {
  return { page, isDone, continueCursor }
}

describe('optimisticallyUpdateValueInPaginatedQuery', () => {
  it('updates every loaded page matching inner args while ignoring other args and unloaded pages', () => {
    const { store, entries, writes } = createFakeLocalStore([
      {
        args: { team: 'alpha', paginationOpts: { numItems: 2, cursor: null, id: 1 } },
        value: pageResult([
          { id: 't1', priority: 1, createdAt: 10, done: false },
          { id: 't2', priority: 2, createdAt: 20, done: false },
        ], false, 'c1'),
      },
      {
        args: { team: 'alpha', paginationOpts: { numItems: 2, cursor: 'c1', id: 1 } },
        value: pageResult([{ id: 't3', priority: 3, createdAt: 30, done: false }], true, 'c2'),
      },
      {
        args: { team: 'alpha', paginationOpts: { numItems: 2, cursor: 'c2', id: 1 } },
        value: undefined,
      },
      {
        args: { team: 'beta', paginationOpts: { numItems: 2, cursor: null, id: 2 } },
        value: pageResult([{ id: 't2', priority: 2, createdAt: 20, done: false }], true, 'c3'),
      },
    ])

    optimisticallyUpdateValueInPaginatedQuery(store, tasksQuery, { team: 'alpha' }, item =>
      item.id === 't2' || item.id === 't3' ? { ...item, done: true } : item)

    expect(writes).toHaveLength(2)
    expect(entries[0]!.value!.page.map(t => [t.id, t.done])).toEqual([['t1', false], ['t2', true]])
    expect(entries[1]!.value!.page.map(t => [t.id, t.done])).toEqual([['t3', true]])
    expect(entries[2]!.value).toBeUndefined()
    expect(entries[3]!.value!.page[0]!.done).toBe(false)
  })
})

describe('insertAtTop', () => {
  it('prepends to the cursor=null page matching argsToMatch and no-ops when unloaded', () => {
    const { store, entries, writes } = createFakeLocalStore([
      {
        args: { team: 'alpha', paginationOpts: { numItems: 2, cursor: 'c1', id: 1 } },
        value: pageResult([{ id: 't2', priority: 2, createdAt: 20 }], true),
      },
      {
        args: { team: 'alpha', paginationOpts: { numItems: 2, cursor: null, id: 1 } },
        value: pageResult([{ id: 't1', priority: 1, createdAt: 10 }], false, 'c1'),
      },
      {
        args: { team: 'beta', paginationOpts: { numItems: 2, cursor: null, id: 2 } },
        value: undefined,
      },
    ])

    const added: Task = { id: 't0', priority: 0, createdAt: 5 }
    insertAtTop({ paginatedQuery: tasksQuery, argsToMatch: { team: 'alpha' }, localQueryStore: store, item: added })
    insertAtTop({ paginatedQuery: tasksQuery, argsToMatch: { team: 'beta' }, localQueryStore: store, item: added })

    expect(writes).toHaveLength(1)
    expect(entries[1]!.value!.page.map(t => t.id)).toEqual(['t0', 't1'])
    expect(entries[0]!.value!.page.map(t => t.id)).toEqual(['t2'])
  })
})

describe('insertAtBottomIfLoaded', () => {
  it('appends only when the matching stream has an isDone page', () => {
    const { store, entries, writes } = createFakeLocalStore([
      {
        args: { team: 'alpha', paginationOpts: { numItems: 2, cursor: null, id: 1 } },
        value: pageResult([{ id: 't1', priority: 1, createdAt: 10 }], false, 'c1'),
      },
      {
        args: { team: 'alpha', paginationOpts: { numItems: 2, cursor: 'c1', id: 1 } },
        value: pageResult([{ id: 't2', priority: 2, createdAt: 20 }], true, 'c2'),
      },
      {
        args: { team: 'beta', paginationOpts: { numItems: 2, cursor: null, id: 2 } },
        value: pageResult([{ id: 'b1', priority: 1, createdAt: 10 }], false, 'b-next'),
      },
    ])

    const added: Task = { id: 't3', priority: 3, createdAt: 30 }
    insertAtBottomIfLoaded({ paginatedQuery: tasksQuery, argsToMatch: { team: 'alpha' }, localQueryStore: store, item: added })
    insertAtBottomIfLoaded({ paginatedQuery: tasksQuery, argsToMatch: { team: 'beta' }, localQueryStore: store, item: added })

    expect(writes).toHaveLength(1)
    expect(entries[1]!.value!.page.map(t => t.id)).toEqual(['t2', 't3'])
    expect(entries[2]!.value!.page.map(t => t.id)).toEqual(['b1'])
  })
})

describe('insertAtPosition', () => {
  it('inserts in ascending order across unsorted pages, between page boundaries, and gates on cursor=null and isDone', () => {
    // Pages returned out of order by getAllQueries to verify sorting by first item key.
    const { store, entries } = createFakeLocalStore([
      {
        args: { team: 'alpha', paginationOpts: { numItems: 2, cursor: 'c1', id: 1 } },
        value: pageResult([
          { id: 't30', priority: 1, createdAt: 30 },
          { id: 't40', priority: 1, createdAt: 40 },
        ], false, 'c2'),
      },
      {
        args: { team: 'alpha', paginationOpts: { numItems: 2, cursor: null, id: 1 } },
        value: pageResult([
          { id: 't10', priority: 1, createdAt: 10 },
          { id: 't20', priority: 1, createdAt: 20 },
        ], false, 'c1'),
      },
    ])

    const base = {
      paginatedQuery: tasksQuery,
      argsToMatch: { team: 'alpha' },
      sortOrder: 'asc' as const,
      sortKeyFromItem: (item: Task) => [item.priority, item.createdAt],
      localQueryStore: store,
    }

    // Before first page (cursor=null -> prepends)
    insertAtPosition({ ...base, item: { id: 't05', priority: 1, createdAt: 5 } })
    // Middle of first page
    insertAtPosition({ ...base, item: { id: 't15', priority: 1, createdAt: 15 } })
    // Strictly between page 1 end (20) and page 2 start (30) -> appends to page 1
    insertAtPosition({ ...base, item: { id: 't25', priority: 1, createdAt: 25 } })
    // Middle of second page
    insertAtPosition({ ...base, item: { id: 't35', priority: 1, createdAt: 35 } })
    // After last loaded page when isDone=false -> skipped
    insertAtPosition({ ...base, item: { id: 't50', priority: 1, createdAt: 50 } })

    expect(entries[1]!.value!.page.map(t => t.id)).toEqual(['t05', 't10', 't15', 't20', 't25'])
    expect(entries[0]!.value!.page.map(t => t.id)).toEqual(['t30', 't35', 't40'])

    // Once last page is done, after-last-page item appends
    entries[0]!.value = { ...entries[0]!.value!, isDone: true }
    insertAtPosition({ ...base, item: { id: 't50', priority: 1, createdAt: 50 } })
    expect(entries[0]!.value!.page.map(t => t.id)).toEqual(['t30', 't35', 't40', 't50'])
  })

  it('inserts in descending order, skips before-first-page without cursor=null, and isolates pagination groups', () => {
    const { store, entries } = createFakeLocalStore([
      // Stream 1: first page loaded (cursor=null), isDone=true
      {
        args: { team: 'alpha', paginationOpts: { numItems: 2, cursor: null, id: 1 } },
        value: pageResult([
          { id: 'd40', priority: 1, createdAt: 40 },
          { id: 'd20', priority: 1, createdAt: 20 },
        ], true, 'c1'),
      },
      // Stream 2 (different paginationOpts.id): first page missing (cursor='c1'), isDone=true
      {
        args: { team: 'alpha', paginationOpts: { numItems: 2, cursor: 'c1', id: 2 } },
        value: pageResult([
          { id: 's30', priority: 1, createdAt: 30 },
          { id: 's10', priority: 1, createdAt: 10 },
        ], true, 'c2'),
      },
    ])

    const base = {
      paginatedQuery: tasksQuery,
      argsToMatch: { team: 'alpha' },
      sortOrder: 'desc' as const,
      sortKeyFromItem: (item: Task) => item.createdAt,
      localQueryStore: store,
    }

    // 50 is before first page in desc order: prepends to Stream 1 (cursor=null), skipped on Stream 2 (cursor='c1')
    insertAtPosition({ ...base, item: { id: 'd50', priority: 1, createdAt: 50 } })
    // 25 falls in the middle of both streams
    insertAtPosition({ ...base, item: { id: 'd25', priority: 1, createdAt: 25 } })
    // 5 is after the last page in desc order: appends to both because isDone=true
    insertAtPosition({ ...base, item: { id: 'd05', priority: 1, createdAt: 5 } })

    expect(entries[0]!.value!.page.map(t => t.id)).toEqual(['d50', 'd40', 'd25', 'd20', 'd05'])
    expect(entries[1]!.value!.page.map(t => t.id)).toEqual(['s30', 'd25', 's10', 'd05'])
  })
})
