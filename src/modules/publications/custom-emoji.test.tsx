// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { PublicationPreview, type Announcement } from './PublicationPreview'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const publication: Announcement = {
  id: 8, media: [], text: '👏👏',
  entities: [0, 2].map(offset => ({ type: 'custom_emoji', custom_emoji_id: '123', offset, length: 2 })),
  rich_message: null,
}

function show(announcement: Announcement, memberEventId?: number) {
  const client = new QueryClient()
  return render(<QueryClientProvider client={client}>
    <PublicationPreview publication={announcement} memberEventId={memberEventId} />
  </QueryClientProvider>)
}

it('loads repeated emoji once within an admin announcement and releases the displayed images', async () => {
  const revoke = vi.fn()
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = () => 'blob:emoji'
    static revokeObjectURL = revoke
  })
  const fetch = vi.fn(async () => new Response(new Blob(['image'], { type: 'image/webp' })))
  vi.stubGlobal('fetch', fetch)
  const { unmount } = show(publication)
  const images = await screen.findAllByRole('img', { name: '👏' })
  expect(images).toHaveLength(2)
  expect(fetch.mock.calls).toHaveLength(1)
  expect(fetch).toHaveBeenCalledWith('/api/v1/admin/publications/8/emoji/123', expect.anything())
  fireEvent.error(images[0])
  expect(screen.getByText('👏')).toBeTruthy()
  unmount()
  expect(revoke).toHaveBeenCalledTimes(2)
})

it('uses the event scope for rich emoji and keeps alternative text for unavailable or malformed IDs', async () => {
  const fetch = vi.fn(async () => new Response(null, { status: 404 }))
  vi.stubGlobal('fetch', fetch)
  const rich_message = { blocks: [{ type: 'paragraph', text: [
    { type: 'custom_emoji', custom_emoji_id: '123', alternative_text: '🎌' },
    { type: 'custom_emoji', custom_emoji_id: '../42', alternative_text: '🌸' },
  ] }] }
  show({ ...publication, rich_message }, 19)
  await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/v1/member/events/19/emoji/123', expect.anything()))
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(screen.getByText('🎌')).toBeTruthy()
  expect(screen.getByText('🌸')).toBeTruthy()
})

it('reveals a spoiler with the keyboard while keeping the enclosed link usable', () => {
  const rich_message = { blocks: [{ type: 'paragraph', text: {
    type: 'spoiler', text: { type: 'url', text: 'Итоги', url: 'https://example.org/results' },
  } }] }
  show({ ...publication, rich_message })
  fireEvent.keyDown(screen.getByRole('button', { name: 'Показать спойлер' }), { key: 'Enter' })
  expect(screen.queryByRole('button', { name: 'Показать спойлер' })).toBeNull()
  expect(screen.getByRole('link', { name: 'Итоги' }).getAttribute('href')).toBe('https://example.org/results')
})

it('reveals one entire entity spoiler including its formatted text and emoji', () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })))
  show({ ...publication, text: 'дарю чай🎁 / сюрприз', entities: [
    { type: 'spoiler', offset: 0, length: 10 },
    { type: 'bold', offset: 5, length: 3 },
    { type: 'custom_emoji', offset: 8, length: 2, custom_emoji_id: '123' },
    { type: 'spoiler', offset: 13, length: 7 },
  ] })
  const [first, second] = screen.getAllByRole('button', { name: 'Показать спойлер' })
  expect(first.textContent).toBe('дарю чай🎁')
  fireEvent.click(first)
  expect(screen.getAllByRole('button', { name: 'Показать спойлер' })).toEqual([second])
  expect(screen.getByText('чай').tagName).toBe('STRONG')
  expect(screen.getByText('🎁')).toBeTruthy()
})
