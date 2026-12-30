// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ProfilePage from '../member/ProfilePage'
import { initializeFontPreset } from './fontPreset'
import { initializeTheme } from './theme'

function mount(client = new QueryClient(), fetcher = async (_url: string, _options: RequestInit) =>
  new Response(JSON.stringify({ show_in_event_lists: false, feedback_enabled: true }))) {
  vi.stubGlobal('fetch', fetcher)
  return render(<QueryClientProvider client={client}><ProfilePage /></QueryClientProvider>)
}

afterEach(() => {
  vi.unstubAllGlobals()
  cleanup()
  localStorage.clear()
  delete document.documentElement.dataset.fontPreset
  delete document.documentElement.dataset.theme
})

it('restores the previous theme and saves theme and font independently', async () => {
  localStorage.setItem('hikari.theme', 'light')
  initializeTheme()
  initializeFontPreset()
  mount()
  const toggle = screen.getByRole('switch', { name: 'Светлая тема', checked: true })
  await userEvent.click(screen.getByRole('radio', { name: /Без засечек/ }))
  expect(document.documentElement.dataset.theme).toBe('light')
  await userEvent.click(toggle)
  expect(screen.getByRole('switch', { name: 'Светлая тема', checked: false })).toBe(toggle)
  expect(document.documentElement.dataset.theme).toBe('dark')
  expect(localStorage.getItem('hikari.theme')).toBe('dark')
  expect(localStorage.getItem('hikari.fontPreset')).toBe('sans')
})

it.each([null, 'obsolete'])('defaults to serif for a missing or unrecognised preference (%s)', saved => {
  if (saved) localStorage.setItem('hikari.fontPreset', saved)
  initializeFontPreset()
  mount()
  expect(document.documentElement.dataset.fontPreset).toBe('serif')
  expect((screen.getByRole('radio', { name: /С засечками/ }) as HTMLInputElement).checked).toBe(true)
})

it.each([['Без засечек', 'sans'], ['Нейрослоп', 'system']])('applies %s immediately and restores it on reload', async (name, id) => {
  initializeFontPreset()
  const first = mount()
  await userEvent.click(screen.getByRole('radio', { name: new RegExp(name) }))
  expect(document.documentElement.dataset.fontPreset).toBe(id)
  first.unmount()
  delete document.documentElement.dataset.fontPreset
  initializeFontPreset()
  mount()
  expect(document.documentElement.dataset.fontPreset).toBe(id)
  expect((screen.getByRole('radio', { name: new RegExp(name) }) as HTMLInputElement).checked).toBe(true)
})

it('saves mutual visibility separately and drops previously loaded event names', async () => {
  const client = new QueryClient()
  const key = ['member', 'event', '5']
  client.setQueryData(key, { participants: [{ display_name: 'Анна' }] })
  const writes: unknown[] = []
  mount(client, async (url, options) => {
    expect(url).toBe('/api/v1/member/profile')
    if (!options.method) return new Response(JSON.stringify({ show_in_event_lists: true }))
    writes.push([options.method, JSON.parse(String(options.body))])
    return new Response(null, { status: 204 })
  })
  const name = 'Показывать меня в списках участников'
  await userEvent.click(await screen.findByRole('switch', { name, checked: true }))
  await waitFor(() => expect(screen.getByRole('switch', { name, checked: false })).toBeTruthy())
  expect(writes).toEqual([['PATCH', { show_in_event_lists: false }]])
  expect(client.getQueryData(key)).toBeUndefined()
})
