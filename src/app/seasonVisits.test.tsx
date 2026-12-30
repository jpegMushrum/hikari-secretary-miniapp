// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { lazy, type ReactNode } from 'react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import Layout from './Layout'
import MemberMascot from '../modules/mascot/MemberMascot'
import MemberSanta from '../modules/santa/MemberSanta'

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); localStorage.clear() })
const json = (value: unknown) => new Response(JSON.stringify(value))

function server() {
  const visits: string[] = []
  const state = { mascotID: 2, userID: 1, failDetail: false, failVisit: false }
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    if (path === '/api/dev/context') return json({ local: false })
    if (path.endsWith('/member/table-preferences')) return json({ tables: {} })
    if (path.endsWith('/member/me')) return json({ first_name: 'Аня', telegram_id: state.userID, is_admin: true })
    const kind = path.includes('/mascot') ? 'mascot' : 'santa'
    const id = kind === 'santa' ? 1 : state.mascotID
    if (path.endsWith('/visibility')) return json({ visible: true, season_id: id, unvisited: !visits.includes(kind + id) })
    if (path.endsWith('/visit') && init?.method === 'POST') {
      if (state.failVisit) return new Response(null, { status: 503 })
      visits.push(kind + JSON.parse(String(init.body)).season_id)
      return new Response(null, { status: 204 })
    }
    if (state.failDetail) return new Response(null, { status: 404 })
    if (kind === 'mascot') return json({ season: { id, phase: 'moderation' } })
    return json({ season: { id, status: 'open', registration_until: '2099-12-01T00:00:00Z',
      exchange_at: '2099-12-15T00:00:00Z', budget: '100 ₽' }, participation: null, recipient: null, draft_wishes: '', participants: [] })
  })
  return { visits, state }
}

function mount(path: string, profile: ReactNode = <h1>Мой профиль</h1>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const rendered = render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}><Routes>
    <Route element={<Layout />}>
      <Route path="/events" element={<h1>Встречи клуба</h1>} />
      <Route path="/events/:id" element={<h1>Встреча</h1>} />
      <Route path="/admin/feedback" element={<h1>Все отзывы</h1>} />
      <Route path="/admin/feedback/:id" element={<h1>Отзыв</h1>} />
      <Route path="/profile" element={profile} />
      <Route path="/santa" element={<MemberSanta />} />
      <Route path="/mascot" element={<MemberMascot />} />
      <Route path="/admin/santa" element={<h1>Панель администратора</h1>} />
    </Route>
  </Routes></MemoryRouter></QueryClientProvider>)
  return { client, unmount: rendered.unmount }
}

const navLink = async (name: RegExp) => within(await screen.findByRole('navigation')).findByRole('link', { name })
const dot = (link: HTMLElement) => within(link).queryByRole('img', { name: 'Новый сезон' })

it.each([
  ['/events/7', 'Мероприятия', 'Встречи клуба'],
  ['/admin/feedback/3', 'Отзывы', 'Все отзывы'],
])('returns from %s to its section without repeating the section link', async (path, label, title) => {
  server()
  mount(path)
  const header = within(await screen.findByRole('banner'))
  await userEvent.click(header.getByRole('link', { name: label }))
  await screen.findByRole('heading', { name: title })
  expect(screen.queryByRole('banner')).toBeNull()
  expect(within(screen.getByRole('main')).getByRole('button', { name: /Открыть меню/ })).toBeTruthy()
})

it('marks only the participant panel opened, remembers it on reload and shows a new season again', async () => {
  localStorage.setItem('hikari.panelVisit.1.profile.0.4.10', '1')
  localStorage.setItem('hikari.panelVisit.1.santa.0.4.10', '1')
  localStorage.setItem('hikari.panelVisit.1.mascot.0.4.9', '1')
  const { visits, state } = server()
  const first = mount('/events')
  const santa = await navLink(/Тайный Санта/)
  const mascot = await navLink(/Выборы маскота/)
  expect(dot(santa)).toBeTruthy()
  expect(dot(mascot)).toBeTruthy()
  await userEvent.click(screen.getByRole('button', { name: 'Открыть меню, есть обновления' }))
  expect(visits).toEqual([])
  await userEvent.click(santa)
  await waitFor(() => expect(dot(santa)).toBeNull())
  expect(dot(mascot)).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Открыть меню, есть обновления' })).toBeTruthy()
  first.unmount()
  const second = mount('/mascot')
  await waitFor(() => expect(visits).toEqual(['santa1', 'mascot2']))
  expect(dot(await navLink(/Тайный Санта/))).toBeNull()
  const profile = await navLink(/Мой профиль/)
  expect(within(profile).getByRole('img', { name: 'Обновление раздела' })).toBeTruthy()
  await userEvent.click(profile)
  await screen.findByRole('button', { name: 'Открыть меню' })
  second.unmount()
  state.mascotID = 3
  mount('/events')
  expect(dot(await navLink(/Выборы маскота/))).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Открыть меню, есть обновления' })).toBeTruthy()
})

it('marks the Santa update even if the participant has already opened this season', async () => {
  const { visits } = server()
  visits.push('santa1')
  mount('/events')
  const santa = await navLink(/Тайный Санта/)
  expect(within(santa).getByRole('img', { name: 'Обновление раздела' })).toBeTruthy()
  await userEvent.click(santa)
  await screen.findByRole('heading', { name: 'Участники обмена' })
  expect(within(santa).queryByRole('img')).toBeNull()
  expect(visits).toEqual(['santa1'])
})

it('marks a release only once its panel has loaded, independently of other users and earlier releases', async () => {
  const { state } = server()
  localStorage.setItem('hikari.panelVisit.1.profile.0.4.10', '1')
  let finish!: () => void
  const loaded = new Promise<void>(resolve => { finish = resolve })
  const Panel = lazy(async () => { await loaded; return { default: () => <h1>Мой профиль</h1> } })
  const first = mount('/PROFILE/', <Panel />)
  const profile = await navLink(/Мой профиль/)
  expect(within(profile).getByRole('img')).toBeTruthy()
  await act(async () => { finish(); await loaded })
  await screen.findByRole('heading', { name: 'Мой профиль' })
  await waitFor(() => expect(within(profile).queryByRole('img')).toBeNull())
  first.unmount()
  const second = mount('/events')
  expect(within(await navLink(/Мой профиль/)).queryByRole('img')).toBeNull()
  second.unmount()
  state.userID = 2
  mount('/events')
  expect(within(await navLink(/Мой профиль/)).getByRole('img')).toBeTruthy()
})

it('remembers visits for the session when browser storage is blocked', async () => {
  const { state } = server()
  state.userID = 99
  const blocked = () => { throw new Error('Storage disabled') }
  vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked })
  const first = mount('/profile')
  await screen.findByRole('heading', { name: 'Мой профиль' })
  first.unmount()
  mount('/events')
  expect(within(await navLink(/Мой профиль/)).queryByRole('img')).toBeNull()
})

it('retains the indicator after an unavailable page or failed write and retries on refresh', async () => {
  const { state, visits } = server()
  state.failDetail = true
  const { client } = mount('/mascot')
  await screen.findByRole('heading', { name: 'Сейчас конкурс недоступен' })
  const link = await navLink(/Выборы маскота/)
  expect(dot(link)).toBeTruthy()
  state.failDetail = false
  state.failVisit = true
  const refresh = () => client.invalidateQueries({ queryKey: ['mascot', 'member', 'view'] })
  await act(refresh)
  await screen.findByText('Приём завершён. Организаторы проверяют заявки.')
  expect(visits).toEqual([])
  expect(dot(link)).toBeTruthy()
  state.failVisit = false
  await act(refresh)
  await waitFor(() => expect(dot(link)).toBeNull())
  expect(visits).toEqual(['mascot2'])
})

it('keeps participant indicators out of the admin management menu', async () => {
  const { visits } = server()
  mount('/admin/santa')
  expect(dot(await navLink(/Тайный Санта/))).toBeNull()
  expect(visits).toEqual([])
})
