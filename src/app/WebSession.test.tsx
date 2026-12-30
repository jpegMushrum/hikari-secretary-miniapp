// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { api, memberApiBlob } from '../shared/api'
import MascotScreen from '../modules/mascot/MascotScreen'
import Layout from './Layout'
import { WebSession } from './WebSession'

const mode = document.createElement('meta')
mode.name = 'hikari-mode'
mode.content = 'web'
let cookies: string
const json = (body: unknown) => new Response(JSON.stringify(body))
const server = vi.fn(async (path: string, _init: RequestInit) => {
  if (path === '/api/v1/member/table-preferences') return json({ tables: {} })
  if (path === '/api/v1/member/me') return json({ telegram_id: 1, first_name: 'Анна', is_admin: true, bot_username: 'club_bot' })
  if (path.endsWith('/visibility')) return json({ visible: false })
  if (path === '/api/v1/auth/logout') return new Response(null, { status: 204 })
  return new Response(null, { status: 401 })
})

beforeEach(() => {
  document.head.append(mode)
  cookies = 'test=1; __Host-hikari_csrf=token_-1'
  vi.spyOn(document, 'cookie', 'get').mockImplementation(() => cookies)
  vi.stubGlobal('fetch', server)
  window.Telegram = { WebApp: { initData: 'ignored', ready: vi.fn() } }
  sessionStorage.setItem('hikari.localProfile', 'admin')
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  server.mockClear()
  mode.remove()
  delete window.Telegram
  sessionStorage.clear()
})

function openPage(path = '/events/2') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}>
    <WebSession>
      <Routes>
        <Route path="/admin/mascot/screen" element={<MascotScreen />} />
        <Route element={<Layout />}>
          <Route index element={null} />
          <Route path="/events" element={<h1>Мероприятия участника</h1>} />
          <Route path="/admin/events" element={<h1>Управление мероприятиями</h1>} />
          <Route path="/events/:id" element={<h1>Встреча</h1>} />
        </Route>
      </Routes>
    </WebSession>
  </MemoryRouter></QueryClientProvider>)
  return client
}

async function login() {
  const link = await screen.findByRole('link', { name: 'Войти через Telegram' })
  const url = new URL((link as HTMLAnchorElement).href)
  expect(url.pathname).toBe('/api/v1/auth/telegram')
  return url.searchParams.get('return_to')
}

it.each(['/events/7?from=list&filter=all', '/admin/mascot/screen'])('preserves %s across sign-in, including projector routes', async path => {
  cookies = ''
  server.mockResolvedValueOnce(new Response(null, { status: 401 }))
  openPage(path)
  expect(await login()).toBe(path)
  expect(server).toHaveBeenCalledTimes(1)
  const [url, { credentials, headers }] = server.mock.calls[0]
  expect(url).toBe(path.includes('mascot') ? '/api/v1/admin/mascot' : '/api/v1/member/me')
  expect(credentials).toBe('same-origin')
  expect(new Headers(headers).has('Authorization')).toBe(false)
  expect(new Headers(headers).has('X-Local-Profile')).toBe(false)
})

it.each([
  { status: 403, isAdmin: false, home: 'Мероприятия участника' },
  { status: 404, isAdmin: true, home: 'Управление мероприятиями' },
  { status: 503, isAdmin: true, home: 'Управление мероприятиями' },
])('allows retry and return to the role home after projector error $status', async ({ status, isAdmin, home }) => {
  server.mockResolvedValueOnce(new Response(null, { status }))
  server.mockResolvedValueOnce(new Response(null, { status }))
  server.mockResolvedValueOnce(json({ telegram_id: 1, first_name: 'Анна', is_admin: isAdmin }))
  openPage('/admin/mascot/screen')

  await userEvent.click(await screen.findByRole('button', { name: 'Повторить' }))
  expect(server.mock.calls.map(([path]) => path)).toEqual(['/api/v1/admin/mascot', '/api/v1/admin/mascot'])

  const link = screen.getByRole('link', { name: 'На главную' })
  expect(link.getAttribute('href')).toBe('/')
  await userEvent.click(link)
  expect(await screen.findByRole('heading', { name: home })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Выйти' })).toBeTruthy()
})

it.each([
  ['denied', 'Вход отменён', '/events/4', '/events/4'],
  ['expired', 'Время подтверждения истекло', '/admin/events', '/admin/events'],
  ['unavailable', 'временно недоступен', '//outside.test', '/'],
  ['invalid', 'Не удалось подтвердить вход', 'https://outside.test', '/'],
])('allows a safe retry after %s', async (error, message, path, expected) => {
  openPage('/login?' + new URLSearchParams({ error, return_to: path }))
  expect(screen.getByRole('alert').textContent).toContain(message)
  expect(await login()).toBe(expected)
  expect(server).not.toHaveBeenCalled()
})

it('logs out with the CSRF cookie and removes protected content and cached data', async () => {
  const client = openPage()
  await screen.findByText('Встреча')
  expect(screen.getByRole('link', { name: 'Открыть бота' }).getAttribute('href')).toBe('https://t.me/club_bot')
  expect(window.Telegram?.WebApp?.ready).not.toHaveBeenCalled()
  expect(client.getQueryData(['member', 'me'])).toBeTruthy()
  await userEvent.click(screen.getByRole('button', { name: 'Выйти' }))
  expect(await login()).toBe('/events/2')
  const [url, { method, headers }] = server.mock.calls.at(-1)!
  expect(url).toBe('/api/v1/auth/logout')
  expect(method).toBe('POST')
  expect(new Headers(headers).get('X-Hikari-CSRF')).toBe('token_-1')
  expect(screen.queryByText('Встреча')).toBeNull()
  expect(client.getQueryCache().getAll()).toHaveLength(0)
})

it('leaves the session available for retry on logout failure', async () => {
  openPage()
  await screen.findByText('Встреча')
  server.mockResolvedValueOnce(new Response(null, { status: 503 }))
  await userEvent.click(screen.getByRole('button', { name: 'Выйти' }))
  expect((await screen.findByRole('alert')).textContent).toContain('Не удалось выйти')
  expect(screen.getByText('Встреча')).toBeTruthy()
})

it('closes the page on an expired session even for a media request', async () => {
  const client = openPage()
  await screen.findByText('Встреча')
  await act(async () => {
    await expect(memberApiBlob('/image')).rejects.toMatchObject({ status: 401 })
  })
  expect(await login()).toBe('/events/2')
  expect(client.getQueryCache().getAll()).toHaveLength(0)
})

it('prevents a stale form from posting after a change of account in another tab', async () => {
  openPage()
  await screen.findByText('Встреча')
  cookies = '__Host-hikari_csrf=other'
  server.mockClear()
  await act(async () => {
    await expect(api('/events/2', { method: 'DELETE' })).rejects.toMatchObject({ status: 401 })
  })
  expect(server).not.toHaveBeenCalled()
  expect(await login()).toBe('/events/2')
})

it('drops cached data when returning to a tab after logout elsewhere', async () => {
  const client = openPage()
  await screen.findByText('Встреча')
  cookies = ''
  act(() => { window.dispatchEvent(new Event('focus')) })
  expect(await login()).toBe('/events/2')
  expect(client.getQueryCache().getAll()).toHaveLength(0)
})
