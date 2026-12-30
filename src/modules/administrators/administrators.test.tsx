// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import Layout from '../../app/Layout'
import { api } from '../../shared/api'
import AdministratorsPage from './AdministratorsPage'

const json = (value: unknown) => new Response(JSON.stringify(value))
const endpoint = '/api/v1/admin/administrators'
const owner = { telegram_user_id: 1, full_name: 'Анна', username: 'owner', is_superadmin: true, granted_at: null }
const user = { id: 2, telegram_user_id: 1234, display_name: 'Ирина', username: 'irina' }

function mount(isAdmin: boolean, superadmin: boolean, path = '/admin/administrators') {
  const identity = { telegram_id: 1, first_name: 'Анна', is_admin: isAdmin, is_superadmin: superadmin }
  const state = { granted: false, fail: false, failList: false, meStatus: 200 }
  const writes: unknown[] = []
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    if (url === '/api/dev/context') return json({ local: false })
    if (url === '/api/v1/member/table-preferences') return json({ tables: {} })
    if (url === '/api/v1/member/me') return state.meStatus === 200 ? json(identity) : new Response(null, { status: state.meStatus })
    if (url.endsWith('/visibility')) return json({ visible: false })
    if (!identity.is_admin) return new Response(null, { status: 403 })
    if (url === endpoint && state.failList) return new Response(null, { status: 503 })
    if (url === endpoint) return json({ items: state.granted
      ? [owner, { ...user, is_superadmin: false, granted_at: '2026-12-01T10:00:00Z' }] : [owner] })
    if (url === endpoint + '/1234') {
      writes.push([init.method, init.body])
      if (state.fail) return new Response(null, { status: 500 })
      state.granted = init.method === 'PUT'
      return new Response(null, { status: 204 })
    }
    if (url.startsWith('/api/v1/admin/people?')) {
      const search = new URL(url, 'https://localhost').searchParams.get('search')
      return json({ items: search === '@irina' ? [owner, user] : [], page: { total_pages: 1 } })
    }
    throw new Error(url)
  })
  vi.stubGlobal('fetch', fetcher)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}>
    <Routes><Route element={<Layout />}>
      <Route path="/admin/administrators" element={<AdministratorsPage />} />
      <Route path="/admin/events" element={<h1>Панель клуба</h1>} />
      <Route path="/events" element={<h1>Встречи клуба</h1>} />
    </Route></Routes>
  </MemoryRouter></QueryClientProvider>)
  return { client, fetcher, identity, state, writes }
}

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); localStorage.clear() })

it.each([
  { admin: true, path: '/admin/administrators' },
  { admin: false, path: '/admin/administrators' },
  { admin: true, path: '/admin/%61dministrators/' },
])('blocks a direct link to $path before requesting the list (admin $admin)', async ({ admin, path }) => {
  const { fetcher } = mount(admin, false, path)
  await screen.findByRole('heading', { name: admin ? 'Панель клуба' : 'Встречи клуба' })
  expect(screen.queryByRole('link', { name: 'Администраторы' })).toBeNull()
  expect(fetcher.mock.calls.some(([url]) => url === endpoint)).toBe(false)
})

it('protects the owner, searches by handle and confirms both changes by Telegram ID', async () => {
  const { writes, state } = mount(true, true)
  const actor = userEvent.setup()
  await screen.findByRole('cell', { name: 'Суперадминистратор' })
  expect(screen.getByRole('link', { name: 'Администраторы' }).getAttribute('href')).toBe('/admin/administrators')
  expect(screen.queryByRole('button', { name: 'Снять права' })).toBeNull()
  await actor.click(screen.getByRole('button', { name: 'Добавить администратора' }))
  await actor.type(screen.getByRole('textbox'), '@irina')
  await screen.findByText('Уже администратор')
  await actor.click(screen.getByRole('button', { name: 'Выбрать' }))
  const dialog = within(screen.getByRole('dialog', { name: 'Назначить администратором?' }))
  expect(dialog.getByText('Ирина')).toBeTruthy()
  expect(dialog.getByText('ID 1234')).toBeTruthy()
  expect(writes).toEqual([])
  await actor.click(dialog.getByRole('button', { name: 'Назначить' }))
  await screen.findByRole('cell', { name: 'Ирина' })
  expect(screen.getByRole('link', { name: '@irina' }).getAttribute('href')).toBe('https://t.me/irina')
  const revoke = () => actor.click(screen.getByRole('button', { name: 'Снять права' }))
  await revoke()
  await actor.click(screen.getByRole('button', { name: 'Отмена' }))
  expect(writes).toEqual([['PUT', undefined]])
  await revoke()
  const confirm = within(screen.getByRole('dialog', { name: 'Снять права администратора?' }))
  state.fail = true
  await actor.click(confirm.getByRole('button', { name: 'Снять права' }))
  await confirm.findByRole('alert')
  expect(screen.getByRole('cell', { name: 'Ирина' })).toBeTruthy()
  state.fail = false
  await actor.click(confirm.getByRole('button', { name: 'Снять права' }))
  await screen.findByText('Права сняты.')
  expect(writes).toEqual([['PUT', undefined], ['DELETE', undefined], ['DELETE', undefined]])
  expect(screen.queryByRole('cell', { name: 'Ирина' })).toBeNull()
})

it('drops admin data and leaves the admin area after an access denial in an open session', async () => {
  const { client, identity } = mount(true, false, '/admin/events')
  await screen.findByText('Панель клуба')
  client.setQueryData(['/people', 'page=1'], { items: [user] })
  client.setQueryData(['mascot', 'admin', 'view'], { entries: [] })
  client.setQueryData(['member', 'profile'], { full_name: 'Анна' })
  identity.is_admin = false
  await act(async () => { await expect(api('/people')).rejects.toMatchObject({ status: 403 }) })
  await screen.findByText('Встречи клуба')
  expect(screen.queryByRole('link', { name: 'Режим администратора' })).toBeNull()
  expect(client.getQueryData(['/people', 'page=1'])).toBeUndefined()
  expect(client.getQueryData(['mascot', 'admin', 'view'])).toBeUndefined()
  expect(client.getQueryData(['member', 'profile'])).toEqual({ full_name: 'Анна' })
})

it('offers admin mode on an open participant page after the next role check', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const { identity } = mount(false, false, '/events')
  await screen.findByText('Встречи клуба')
  expect(screen.queryByRole('link', { name: 'Режим администратора' })).toBeNull()
  identity.is_admin = true
  await act(() => vi.advanceTimersByTimeAsync(60_000))
  await screen.findByRole('link', { name: 'Режим администратора' })
})

it('preserves the admin form across temporary identity errors but closes it on denial', async () => {
  const { client, state } = mount(true, true)
  await screen.findByRole('cell', { name: 'Суперадминистратор' })
  const actor = userEvent.setup()
  await actor.click(screen.getByRole('button', { name: 'Добавить администратора' }))
  await actor.type(screen.getByRole('textbox'), '@irina')
  const refresh = () => act(() => client.refetchQueries({ queryKey: ['member', 'me'] }))
  state.meStatus = 503
  await refresh()
  await waitFor(() => expect(client.getQueryState(['member', 'me'])?.status).toBe('error'))
  expect(screen.getByDisplayValue('@irina')).toBeTruthy()
  state.meStatus = 200
  await refresh()
  expect(screen.getByDisplayValue('@irina')).toBeTruthy()
  state.meStatus = 403
  await refresh()
  await screen.findByRole('alert')
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('retries a failed admin refresh from the open confirmation before submitting', async () => {
  const { client, state, writes } = mount(true, true)
  const actor = userEvent.setup()
  state.granted = true
  await actor.click(await screen.findByRole('button', { name: 'Снять права' }))
  const dialog = within(screen.getByRole('dialog'))
  state.failList = true
  await act(() => client.refetchQueries({ queryKey: ['/administrators'] }))
  const retry = await dialog.findByRole('button', { name: 'Повторить' })
  const submit = dialog.getByRole<HTMLButtonElement>('button', { name: 'Снять права' })
  expect(submit.disabled).toBe(true)
  state.failList = false
  await actor.click(retry)
  await screen.findByRole('cell', { name: 'Ирина' })
  await actor.click(submit)
  await screen.findByText('Права сняты.')
  expect(writes).toEqual([['DELETE', undefined]])
})

it('reacts to refreshed roles without changing the user', async () => {
  const { client, identity } = mount(true, true)
  await screen.findByRole('cell', { name: 'Суперадминистратор' })
  const refresh = () => act(() => client.invalidateQueries({ queryKey: ['member', 'me'] }))
  identity.is_superadmin = false
  await refresh()
  await screen.findByText('Панель клуба')
  expect(screen.queryByRole('link', { name: 'Администраторы' })).toBeNull()
  expect(client.getQueryData(['/administrators'])).toBeUndefined()
  identity.is_admin = false
  await refresh()
  await screen.findByText('Встречи клуба')
})
