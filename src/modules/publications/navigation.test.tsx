// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import PublicationsPage from './PublicationsPage'
import PublicationDetail from './PublicationDetail'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  document.documentElement.scrollTop = 0
})

it('returns from a publication to the expanded repost queue at the same position and filter', async () => {
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/publications/reposts')) return Response.json({
      items: [{ id: 8, publication_id: 7, title: 'Встреча клуба', target_name: 'Канал', status: 'pending' }],
    })
    if (url.endsWith('/publications/7')) return Response.json({
      id: 7, text: 'Текст анонса', status: 'sent', deliveries: [], media: [], entities: [], reposts: [],
    })
    return Response.json({ items: [], page: { number: 1, size: 10, total_items: 0, total_pages: 0 } })
  })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}>
    <MemoryRouter initialEntries={['/admin/events/drafts?status=sent']}>
      <Routes>
        <Route path="/admin/events/drafts" element={<PublicationsPage />} />
        <Route path="/admin/publications/:id" element={<PublicationDetail />} />
      </Routes>
    </MemoryRouter>
  </QueryClientProvider>)
  const user = userEvent.setup()
  await user.click(screen.getByText('Очередь репостов'))
  const publication = await screen.findByRole('link', { name: 'Встреча клуба' })
  document.documentElement.scrollTop = 285
  await user.click(publication)
  await screen.findByText('Текст анонса')
  await user.click(screen.getByRole('link', { name: 'Назад к списку' }))
  const restored = await screen.findByRole('link', { name: 'Встреча клуба' })
  expect(restored.closest('details')?.open).toBe(true)
  expect(screen.getByLabelText<HTMLSelectElement>('Статус публикации').value).toBe('sent')
  expect(document.documentElement.scrollTop).toBe(285)
  client.clear()
})
