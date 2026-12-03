import { useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import { PageHeader } from '../../shared/components'
import { fontPresets, resolveFontPreset, selectFontPreset } from './fontPreset'
import './settings.css'
import { selectTheme, type Theme } from './theme'

export default function SettingsPage() {
  const [selected, setSelected] = useState(() => resolveFontPreset(document.documentElement.dataset.fontPreset))
  const [theme, setTheme] = useState<Theme>(() => document.documentElement.dataset.theme === 'light' ? 'light' : 'dark')

  return <>
    <PageHeader title="Настройки" />
    <button className="theme-setting" type="button" role="switch" aria-label="Светлая тема"
      aria-checked={theme === 'light'} onClick={() => {
      const next = theme === 'dark' ? 'light' : 'dark'
      selectTheme(next)
      setTheme(next)
    }}>
      <span>Тема:</span>
      <Moon size={18} aria-hidden="true" />
      <span className="theme-track" aria-hidden="true" />
      <Sun size={18} aria-hidden="true" />
    </button>
    <fieldset className="font-settings">
      <legend>Шрифт</legend>
      {fontPresets.map(preset => (
        <label key={preset.id}>
          <input type="radio" name="font-preset" value={preset.id} checked={selected === preset.id}
            onChange={() => { selectFontPreset(preset.id); setSelected(preset.id) }} />
          <span>{preset.label}<small>{preset.description}</small></span>
        </label>
      ))}
    </fieldset>
  </>
}
