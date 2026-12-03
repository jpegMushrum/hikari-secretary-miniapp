// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SettingsPage from './SettingsPage'
import { initializeFontPreset } from './fontPreset'
import { initializeTheme } from './theme'

afterEach(() => {
  cleanup()
  localStorage.clear()
  delete document.documentElement.dataset.fontPreset
  delete document.documentElement.dataset.theme
})

it('restores the previous theme and saves theme and font independently', async () => {
  localStorage.setItem('hikari.theme', 'light')
  initializeTheme()
  initializeFontPreset()
  render(<SettingsPage />)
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
  render(<SettingsPage />)
  expect(document.documentElement.dataset.fontPreset).toBe('serif')
  expect((screen.getByRole('radio', { name: /С засечками/ }) as HTMLInputElement).checked).toBe(true)
})

it.each([['Без засечек', 'sans'], ['Нейрослоп', 'system']])('applies %s immediately and restores it on reload', async (name, id) => {
  initializeFontPreset()
  const first = render(<SettingsPage />)
  await userEvent.click(screen.getByRole('radio', { name: new RegExp(name) }))
  expect(document.documentElement.dataset.fontPreset).toBe(id)
  first.unmount()
  delete document.documentElement.dataset.fontPreset
  initializeFontPreset()
  render(<SettingsPage />)
  expect(document.documentElement.dataset.fontPreset).toBe(id)
  expect((screen.getByRole('radio', { name: new RegExp(name) }) as HTMLInputElement).checked).toBe(true)
})
