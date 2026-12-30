// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { prepareWebRequest, watchWebSession } from './webSession'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('refreshes the original tab once after a second login without reusing its form', () => {
  const reload = vi.fn()
  const end = vi.fn()
  vi.stubGlobal('location', { pathname: '/events/42', reload })
  const cookies = vi.spyOn(document, 'cookie', 'get').mockReturnValue('__Host-hikari_csrf=first')
  const stop = watchWebSession(end)
  try {
    window.dispatchEvent(new Event('focus'))
    expect(reload).not.toHaveBeenCalled()
    cookies.mockReturnValue('__Host-hikari_csrf=second')
    window.dispatchEvent(new Event('focus'))
    window.dispatchEvent(new Event('pageshow'))
    expect(end).toHaveBeenCalledOnce()
    expect(reload).toHaveBeenCalledOnce()
    expect(prepareWebRequest(new Headers(), 'POST')).toBe(false)
  } finally {
    stop()
  }
})
