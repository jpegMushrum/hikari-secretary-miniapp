export const fontPresets = [
  { id: 'serif', label: 'С засечками', description: 'Cactus Classical Serif + Zen Old Mincho' },
  { id: 'sans', label: 'Без засечек', description: 'Nunito + Zen Kaku Gothic New' },
  { id: 'system', label: 'Нейрослоп', description: 'Привычный шрифт интерфейса' },
] as const

export type FontPreset = (typeof fontPresets)[number]['id']
const storageKey = 'hikari.fontPreset'

export function resolveFontPreset(value?: string | null): FontPreset {
  return fontPresets.find(preset => preset.id === value)?.id ?? 'serif'
}

export function initializeFontPreset() {
  let saved: string | null = null
  try { saved = localStorage.getItem(storageKey) } catch {}
  document.documentElement.dataset.fontPreset = resolveFontPreset(saved)
}

export function selectFontPreset(preset: FontPreset) {
  document.documentElement.dataset.fontPreset = preset
  try { localStorage.setItem(storageKey, preset) } catch {}
}
