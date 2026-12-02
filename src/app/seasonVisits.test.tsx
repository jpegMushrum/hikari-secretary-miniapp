// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import Layout from './Layout'
import MemberMascot from '../modules/mascot/MemberMascot'
import MemberSanta from '../modules/santa/MemberSanta'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const json = (value: unknown) => new Response(JSON.stringify(value))

function server() {
  const visits: string[] = []
  const state = { mascotID: 2, failDetail: false, failVisit: false }
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    if (path === '/api/dev/context') return json({ local: false })
    if (path.endsWith('/member/me')) return json({ first_name: 'Аня', telegram_id: 1, is_admin: true })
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
      exchange_at: '2099-12-15T00:00:00Z', budget: '100 ₽' }, participation: null, recipient: null, draft_wishes: '' })
  })
  return { visits, state }
}

function mount(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const rendered = render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}><Routes>
    <Route element={<Layout />}>
      <Route path="/events" element={<h1>Встречи клуба</h1>} />
      <Route path="/santa" element={<MemberSanta />} />
      <Route path="/mascot" element={<MemberMascot />} />
      <Route path="/admin/santa" element={<h1>Панель администратора</h1>} />
    </Route>
  </Routes></MemoryRouter></QueryClientProvider>)
  return { client, unmount: rendered.unmount }
}

const navLink = async (name: RegExp) => within(await screen.findByRole('navigation')).findByRole('link', { name })
const dot = (link: HTMLElement) => within(link).queryByRole('img', { name: 'Новый сезон' })

it('marks only the participant panel opened, remembers it on reload and shows a new season again', async () => {
  const { visits, state } = server()
  const first = mount('/events')
  const santa = await navLink(/Тайный Санта/)
  const mascot = await navLink(/Выборы маскота/)
  expect(dot(santa)).toBeTruthy()
  expect(dot(mascot)).toBeTruthy()
  await userEvent.click(screen.getByRole('button', { name: 'Открыть меню, есть новые сезоны' }))
  expect(visits).toEqual([])
  await userEvent.click(santa)
  await waitFor(() => expect(dot(santa)).toBeNull())
  expect(dot(mascot)).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Открыть меню, есть новые сезоны' })).toBeTruthy()
  first.unmount()
  const second = mount('/mascot')
  await waitFor(() => expect(visits).toEqual(['santa1', 'mascot2']))
  expect(dot(await navLink(/Тайный Санта/))).toBeNull()
  await screen.findByRole('button', { name: 'Открыть меню' })
  second.unmount()
  state.mascotID = 3
  mount('/events')
  expect(dot(await navLink(/Выборы маскота/))).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Открыть меню, есть новые сезоны' })).toBeTruthy()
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
