import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { memberApi } from './api'

// Stable API keys. The labels also identify settings written by earlier clients.
const labels = {
  admin_events: 'Мероприятия',
  admin_participants: 'Участники мероприятия',
  admin_people: 'Участники',
  admin_feedback: 'Отзывы',
  admin_publications: 'Публикации',
  admin_ai: 'История тем',
  admin_administrators: 'Администраторы',
  admin_santa: 'Участники Тайного Санты',
  member_events: 'Мероприятия участника',
  member_participants: 'Участники предстоящей встречи',
}
export type TableId = keyof typeof labels
type Settings = {
  column_order?: string[]
  visibility?: Record<string, boolean>
  compact_status?: boolean
  page_size?: number
  sorting?: { field: string; order: 'asc' | 'desc' }
}
type Tables = Partial<Record<TableId, Settings>>
type Patch = { changes: Settings } | { reset: true } | { initial: Settings }
type Edit = { id: TableId; patch: Patch; failed?: boolean }
const endpoint = '/table-preferences'
const tableIds = Object.keys(labels) as TableId[]

function read(key: string) {
  try { return JSON.parse(localStorage.getItem(key) || 'null') } catch { return null }
}

function cached(user: number, id: TableId): Settings {
  const key = 'hikari.columns.' + user + '.' + labels[id]
  const order = read(key + '.order')
  const visible = read(key)
  const list = read(key + '.list')
  const valid = (field: string) => typeof field === 'string' && /^[a-z][a-z0-9_]{0,63}$/.test(field)
  const result: Settings = {}
  if (Array.isArray(order) && order.length && order.length <= 64 && order.every(valid)) {
    result.column_order = [...new Set<string>(order)]
  }
  if (visible && typeof visible === 'object' && !Array.isArray(visible)) {
    const entries = Object.entries(visible).filter(([field, value]) => valid(field) && typeof value === 'boolean')
    if (entries.length && entries.length <= 64) result.visibility = Object.fromEntries(entries) as Record<string, boolean>
  }
  if (id === 'admin_participants' && read('hikari.participant-view.' + user)?.compactStatus === true) {
    result.compact_status = true
  }
  if ([10, 20, 30].includes(list?.page_size)) result.page_size = list.page_size
  if (valid(list?.sorting?.field) && ['asc', 'desc'].includes(list.sorting.order)) {
    result.sorting = { field: list.sorting.field, order: list.sorting.order }
  }
  return result
}

function cache(user: number, id: TableId, settings: Settings) {
  const key = 'hikari.columns.' + user + '.' + labels[id]
  const { visibility, column_order, compact_status, page_size, sorting } = settings
  try {
    localStorage.setItem(key, JSON.stringify(visibility ?? {}))
    localStorage.setItem(key + '.order', JSON.stringify(column_order ?? []))
    localStorage.setItem(key + '.list', JSON.stringify({ page_size, sorting }))
    if (id === 'admin_participants') {
      localStorage.setItem('hikari.participant-view.' + user, JSON.stringify({ compactStatus: !!compact_status }))
    }
  } catch { /* Storage is optional in private browsing. */ }
}

function localTables(user: number) {
  const tables: Tables = {}
  for (const id of tableIds) {
    const settings = cached(user, id)
    if (Object.keys(settings).length) tables[id] = settings
  }
  return tables
}

const TableContext = createContext<{
  user: number
  tables: Tables
  change: (edit: Edit) => void
  retry: (id: TableId) => void
  readError: boolean
  failures: Set<TableId>
  loading: boolean
} | null>(null)

function apply(current: Settings, patch: Patch): Settings {
  if ('reset' in patch) return {}
  if ('initial' in patch) return current
  const next = { ...current, ...patch.changes }
  if (next.visibility && Object.keys(next.visibility).length) {
    next.visibility = { ...current.visibility, ...next.visibility }
  }
  return next
}

// Keep pending writes across route changes, in order within each table.
export function TablePreferencesProvider({ user, children }: { user: number; children: ReactNode }) {
  const client = useQueryClient()
  const key = ['member', 'table-preferences', user]
  const [initial] = useState(() => localTables(user))
  const [queue, setQueue] = useState<Edit[]>([])
  const previous = useRef<Tables>({})
  const query = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => (await memberApi<{ tables: Tables }>(endpoint, { signal })).tables,
    refetchOnWindowFocus: 'always',
    refetchInterval: 60_000,
    retry: false,
  })

  useEffect(() => {
    const tables = query.data
    if (!tables) return
    const imports: Edit[] = []
    for (const id of tableIds) {
      // An empty server object is an explicit reset.
      if (tables[id]) {
        if (previous.current[id] !== tables[id]) cache(user, id, tables[id])
      } else if (initial[id]) imports.push({ id, patch: { initial: initial[id] } })
    }
    previous.current = tables
    if (imports.length) setQueue(current => [
      ...current, ...imports.filter(edit => !current.some(other => other.id === edit.id)),
    ])
  }, [query.data, initial, user])

  const { mutate, isPending } = useMutation({
    mutationFn: ({ id, patch }: Edit) => {
      // If the first read is late or failed, seed and edit atomically. The
      // server ignores the seed whenever another client got there first.
      const body = 'changes' in patch && !query.data?.[id] && initial[id]
        ? { initial: initial[id], ...patch } : patch
      return memberApi<Settings>(endpoint + '/' + id, { method: 'PATCH', body: JSON.stringify(body) })
    },
    onSuccess: async (settings, edit) => {
      const refresh = client.isFetching({ queryKey: key }) || !client.getQueryData(key)
      if (refresh) await client.cancelQueries({ queryKey: key })
      client.setQueryData<Tables>(key, old => ({ ...old, [edit.id]: settings }))
      setQueue(current => current.filter(item => item !== edit))
      if (refresh) void client.invalidateQueries({ queryKey: key })
    },
    onError: (_, edit) => setQueue(current =>
      current.map(item => item === edit ? { ...item, failed: true } : item)),
  })
  const failures = new Set(queue.filter(edit => edit.failed).map(edit => edit.id))
  const next = queue.find(edit => !failures.has(edit.id))
  useEffect(() => {
    if (next && !isPending) mutate(next)
  }, [next, isPending, mutate])

  const tables = { ...initial, ...query.data }
  for (const { id, patch } of queue) tables[id] = apply(tables[id] ?? {}, patch)
  return <TableContext.Provider value={{
    user, tables, loading: query.isLoading, failures, readError: query.isError,
    change: edit => setQueue(current => [...current, edit]),
    retry: id => {
      if (failures.has(id)) setQueue(current => current.map(edit =>
        edit.id === id && edit.failed ? { ...edit, failed: false } : edit))
      else void query.refetch()
    },
  }}>{children}</TableContext.Provider>
}

export function useTablePreferences(id?: TableId) {
  const context = useContext(TableContext)
  const user = context?.user ?? 0
  const [local, setLocal] = useState(() => id ? cached(user, id) : {})
  const settings = (id && context?.tables[id]) ?? local
  const failed = id && context?.failures.has(id)
  useEffect(() => {
    if (!context && id) cache(user, id, settings)
  }, [context, user, id, settings])
  function change(patch: Patch) {
    if (context && id) context.change({ id, patch })
    else setLocal(current => apply(current, patch))
  }
  return {
    name: id && labels[id],
    resetColumns: () => change({ changes: {
      column_order: [], visibility: {}, ...(id === 'admin_participants' && { compact_status: false }),
    } }),
    settings,
    update: (changes: Settings) => change({ changes }),
    reset: () => change({ reset: true }),
    loading: !!id && context?.loading,
    retry: id && context && (failed || context.readError) ? () => context.retry(id) : undefined,
    failed,
  }
}
