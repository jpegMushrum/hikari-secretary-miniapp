// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { openSeasonFromLaunch } from './telegram'

afterEach(() => {
  delete window.Telegram
  window.history.replaceState(null, '', '/')
})

it.each(['santa', 'mascot'])('opens the %s member panel directly from Telegram', season => {
  window.Telegram = { WebApp: { initData: new URLSearchParams({ start_param: season }).toString() } }
  openSeasonFromLaunch()
  expect(window.location.pathname).toBe('/' + season)
})

it('consumes the browser launch parameter without adding a Back step or losing other URL data', () => {
  window.history.replaceState({ idx: 0 }, '', '/?tgWebAppStartParam=santa&lang=ru#telegram')
  const length = window.history.length
  openSeasonFromLaunch()
  expect(window.location.pathname + window.location.search + window.location.hash).toBe('/santa?lang=ru#telegram')
  expect(window.history.length).toBe(length)
  expect(window.history.state).toEqual({ idx: 0 })
})

it.each(['/', '/?tgWebAppStartParam=/admin/santa', '/events?tgWebAppStartParam=santa'])(
  'preserves normal navigation at %s', path => {
    window.history.replaceState(null, '', path)
    openSeasonFromLaunch()
    expect(window.location.pathname + window.location.search).toBe(path)
  },
)
