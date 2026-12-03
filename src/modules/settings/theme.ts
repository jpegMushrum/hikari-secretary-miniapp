export type Theme = 'dark' | 'light'
const key = 'hikari.theme'

export function initializeTheme() {
  let saved: string | null = null
  try { saved = localStorage.getItem(key) } catch {}
  document.documentElement.dataset.theme = saved === 'light' ? 'light' : 'dark'
}

export function selectTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme
  try { localStorage.setItem(key, theme) } catch {}
}
