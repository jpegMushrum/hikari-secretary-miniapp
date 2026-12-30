// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import PeoplePage from '../modules/people/PeoplePage'
import { TablePreferencesProvider } from './tablePreferences'

const endpoint = '/api/v1/member/table-preferences'
const localKey = 'hikari.columns.11.Участники'
const json = (body: unknown) => new Response(JSON.stringify(body))
type Tables = Record<string, Record<string, unknown>>

function open(tables: Tables, user = 11, search = '', failRead = false) {
  const writes: unknown[] = []
  const requests: URLSearchParams[] = []
  const network = { failWrite: false, failRead }
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    if (path === endpoint) return network.failRead ? new Response(null, { status: 503 }) : json({ tables })
    if (path.startsWith(endpoint + '/') && init.method === 'PATCH') {
      const id = path.slice(endpoint.length + 1)
      const body = JSON.parse(String(init.body))
      writes.push(body)
      if (network.failWrite) return new Response(null, { status: 503 })
      const current = tables[id] ?? body.initial ?? {}
      tables[id] = body.reset ? {} : { ...current, ...body.changes }
      if (Object.keys(body.changes?.visibility ?? {}).length) {
        tables[id].visibility = Object.assign({}, current.visibility, body.changes.visibility)
      }
      return json(tables[id])
    }
    if (path.startsWith('/api/v1/admin/people?')) {
      const params = new URL(path, 'https://localhost').searchParams
      requests.push(params)
      return json({ items: [], page: { number: Number(params.get('page')), total_items: 0, total_pages: 1 } })
    }
    throw new Error('Unexpected request: ' + path)
  })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = render(<QueryClientProvider client={client}>
    <MemoryRouter initialEntries={['/admin/people' + search]}>
      <TablePreferencesProvider user={user}><PeoplePage /></TablePreferencesProvider>
    </MemoryRouter>
  </QueryClientProvider>)
  return { writes, network, unmount: view.unmount, lastRequest: () => requests.at(-1) }
}

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
})

it('imports legacy columns once and uses the resulting layout on a device with no cache', async () => {
  localStorage.setItem(localKey, JSON.stringify({ id: false }))
  localStorage.setItem(localKey + '.order', JSON.stringify(['visits', 'id', 'name']))
  const tables: Tables = {}
  const first = open(tables)
  await screen.findByText('Найдено: 0')
  expect(first.writes).toEqual([{ initial: { visibility: { id: false }, column_order: ['visits', 'id', 'name'] } }])
  first.unmount()
  localStorage.clear()
  const other = open(tables)
  await screen.findByText('Найдено: 0')
  expect(screen.getAllByRole('columnheader')[0].textContent).toBe('Посещения')
  expect(screen.queryByRole('columnheader', { name: 'ID' })).toBeNull()
  expect(other.writes).toEqual([])
})

it('shares sorting and page size without storing search, filters or the current page', async () => {
  const user = userEvent.setup()
  const tables: Tables = {}
  const first = open(tables, 11, '?page=3&search=test&is_itmo_student=true')
  await screen.findByText('Найдено: 0')
  expect(first.lastRequest()?.get('page')).toBe('3')
  await user.click(screen.getByRole('button', { name: 'Посещения' }))
  await user.selectOptions(screen.getByLabelText('На странице'), '20')
  await waitFor(() => expect(tables.admin_people).toEqual({
    sorting: { field: 'visits', order: 'asc' }, page_size: 20,
  }))
  expect(first.lastRequest()?.get('is_itmo_student')).toBe('true')
  expect(first.lastRequest()?.get('search')).toBe('test')
  first.unmount()
  localStorage.clear()
  const second = open(tables)
  await screen.findByText('Найдено: 0')
  expect(Object.fromEntries(second.lastRequest()!)).toEqual({
    page: '1', page_size: '20', sort: 'visits', order: 'asc',
  })
  expect(screen.getByRole('columnheader', { name: 'Посещения' }).getAttribute('aria-sort')).toBe('ascending')
})

it('does not undo a change to another column made on a second device', async () => {
  const tables: Tables = { admin_people: {} }
  open(tables)
  await screen.findByText('Найдено: 0')
  const user = userEvent.setup()
  await user.click(screen.getByText('Колонки'))
  await user.click(screen.getByRole('checkbox', { name: 'ID' }))
  await waitFor(() => expect(tables.admin_people.visibility).toEqual({ id: false }))
  // The other device made ID visible again before this one refreshed.
  tables.admin_people = { visibility: { id: true } }
  await user.click(screen.getByRole('checkbox', { name: 'ИТМО' }))
  await waitFor(() => expect(tables.admin_people.visibility).toEqual({ id: true, is_itmo_student: false }))
  await screen.findByRole('columnheader', { name: 'ID' })
})

it('uses the server layout even when another table fails to import', async () => {
  localStorage.setItem('hikari.columns.11.Отзывы', JSON.stringify({ id: false }))
  const tables = { admin_people: { visibility: { visits: false } } }
  const { network, writes } = open(tables)
  network.failWrite = true
  await screen.findByText('Найдено: 0')
  await waitFor(() => expect(writes.length).toBe(1))
  expect(screen.queryByRole('columnheader', { name: 'Посещения' })).toBeNull()
  expect(screen.queryByRole('alert')).toBeNull()
  network.failWrite = false
  await userEvent.setup().selectOptions(screen.getByLabelText('На странице'), '20')
  await waitFor(() => expect(tables.admin_people).toMatchObject({ page_size: 20 }))
})

it('keeps preferences separate when two users share a browser', async () => {
  const first = open({ admin_people: { visibility: { id: false }, page_size: 30 } })
  await screen.findByText('Найдено: 0')
  expect(screen.queryByRole('columnheader', { name: 'ID' })).toBeNull()
  first.unmount()
  const second = open({}, 22)
  await screen.findByText('Найдено: 0')
  expect(screen.getByRole('columnheader', { name: 'ID' })).toBeTruthy()
  expect(second.lastRequest()?.get('page_size')).toBe('10')
  expect(second.writes).toEqual([])
})

it.each([false, true])('preserves the correct order when sorting after a failed first read (remote layout: %s)', async (remote) => {
  const order = ['visits', 'id', 'name']
  const expected = remote ? ['id', 'name', 'visits'] : order
  localStorage.setItem(localKey + '.order', JSON.stringify(order))
  const tables: Tables = remote ? { admin_people: { column_order: expected } } : {}
  const { network } = open(tables, 11, '', true)
  await screen.findByText('Найдено: 0')
  expect(screen.getAllByRole('columnheader')[0].textContent).toBe('Посещения')
  network.failRead = false
  await userEvent.setup().click(screen.getByRole('button', { name: 'Посещения' }))
  await waitFor(() => expect(tables.admin_people).toMatchObject({
    column_order: expected, sorting: { field: 'visits', order: 'asc' },
  }))
  await waitFor(() => expect(screen.getAllByRole('columnheader')[0].textContent).toBe(remote ? 'ID' : 'Посещения'))
})

it('refreshes on return and does not restore stale local choices after another device resets the table', async () => {
  const user = userEvent.setup()
  const tables: Tables = { admin_people: { visibility: { id: false } } }
  const first = open(tables)
  await screen.findByText('Найдено: 0')
  tables.admin_people = { sorting: { field: 'visits', order: 'desc' }, page_size: 20 }
  fireEvent(document, new Event('visibilitychange', { bubbles: true }))
  await waitFor(() => expect(first.lastRequest()?.get('page_size')).toBe('20'))
  expect(screen.getByRole('columnheader', { name: 'Посещения' }).getAttribute('aria-sort')).toBe('descending')
  await user.click(screen.getByText('Колонки'))
  await user.click(screen.getByRole('button', { name: 'Сбросить настройки таблицы' }))
  await waitFor(() => expect(tables.admin_people).toEqual({}))
  first.unmount()
  localStorage.setItem(localKey, JSON.stringify({ id: false }))
  const other = open(tables)
  await screen.findByText('Найдено: 0')
  expect(screen.getByRole('columnheader', { name: 'ID' })).toBeTruthy()
  expect(other.lastRequest()?.get('page_size')).toBe('10')
  expect(other.lastRequest()?.get('sort')).toBe('name')
  expect(other.writes).toEqual([])
})

it('retains the last good layout on a failed refresh and recovers without overwriting a remote change', async () => {
  const tables: Tables = { admin_people: { visibility: { id: false } } }
  const { network, writes } = open(tables)
  await screen.findByText('Найдено: 0')
  network.failRead = true
  fireEvent(document, new Event('visibilitychange', { bubbles: true }))
  await screen.findByRole('alert')
  expect(screen.queryByRole('columnheader', { name: 'ID' })).toBeNull()
  network.failRead = false
  tables.admin_people = {}
  await userEvent.setup().click(screen.getByRole('button', { name: 'Повторить' }))
  await screen.findByRole('columnheader', { name: 'ID' })
  expect(writes).toEqual([])
})

it('retries a failed write without losing the choice or letting a later change overtake it', async () => {
  const user = userEvent.setup()
  const tables: Tables = {}
  const { network } = open(tables)
  await screen.findByText('Найдено: 0')
  network.failWrite = true
  await user.selectOptions(screen.getByLabelText('На странице'), '30')
  await screen.findByRole('alert')
  expect(tables.admin_people).toBeUndefined()
  await user.click(screen.getByRole('button', { name: 'Посещения' }))
  network.failWrite = false
  await user.click(screen.getByRole('button', { name: 'Повторить' }))
  await waitFor(() => expect(tables.admin_people).toEqual({
    page_size: 30, sorting: { field: 'visits', order: 'asc' },
  }))
  expect(screen.queryByRole('alert')).toBeNull()
})
