import { useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { memberApi, type MemberProfile } from '../../shared/api'
import { ErrorState, Loading, PageHeader } from '../../shared/components'
import { fontPresets, resolveFontPreset, selectFontPreset } from './fontPreset'
import './settings.css'
import { selectTheme, type Theme } from './theme'

function EventListPreference() {
  const client = useQueryClient()
  const profileKey = ['member', 'profile']
  const profile = useQuery({
    queryKey: profileKey,
    staleTime: 0,
    refetchOnWindowFocus: true,
    queryFn: ({ signal }) => memberApi<MemberProfile>('/profile', { signal }),
  })
  const visibility = useMutation({
    mutationFn: (enabled: boolean) => memberApi<void>('/profile', {
      method: 'PATCH', body: JSON.stringify({ show_in_event_lists: enabled }),
    }),
    onSuccess: async (_, enabled) => {
      await client.cancelQueries({ queryKey: profileKey })
      client.setQueryData<MemberProfile>(profileKey, current =>
        current && { ...current, show_in_event_lists: enabled })
      await client.resetQueries({ queryKey: ['member', 'event'] })
    },
  })
  if (profile.isPending) return <Loading />
  if (profile.error) return <ErrorState error={profile.error} retry={() => void profile.refetch()} />
  const visible = profile.data.show_in_event_lists
  return <>
    <button className="settings-switch" type="button" role="switch" aria-checked={visible} aria-describedby="event-list-description"
      disabled={visibility.isPending || profile.isFetching} onClick={() => visibility.mutate(!visible)}>
      <span>Показывать меня в списках участников</span>
      <span className="settings-track" aria-hidden="true" />
    </button>
    <small id="event-list-description">
      Вы сможете видеть имя и @username из Telegram участников с открытым профилем, записавшихся на встречу.
      Другие участники с открытым профилем увидят вас.
    </small>
    {visibility.error && <ErrorState error={visibility.error} />}
  </>
}

export default function SettingsPage() {
  const [selected, setSelected] = useState(() => resolveFontPreset(document.documentElement.dataset.fontPreset))
  const [theme, setTheme] = useState<Theme>(() => document.documentElement.dataset.theme === 'light' ? 'light' : 'dark')

  return <>
    <PageHeader title="Настройки" />
    <button className="settings-switch" type="button" role="switch" aria-label="Светлая тема"
      aria-checked={theme === 'light'} onClick={() => {
      const next = theme === 'dark' ? 'light' : 'dark'
      selectTheme(next)
      setTheme(next)
    }}>
      <span>Тема:</span>
      <Moon size={18} aria-hidden="true" />
      <span className="settings-track" aria-hidden="true" />
      <Sun size={18} aria-hidden="true" />
    </button>
    <fieldset className="settings-group">
      <legend>Шрифт</legend>
      {fontPresets.map(preset => (
        <label key={preset.id}>
          <input type="radio" name="font-preset" value={preset.id} checked={selected === preset.id}
            onChange={() => { selectFontPreset(preset.id); setSelected(preset.id) }} />
          <span>{preset.label}<small>{preset.description}</small></span>
        </label>
      ))}
    </fieldset>
    <fieldset className="settings-group">
      <legend>Приватность</legend>
      <EventListPreference />
    </fieldset>
  </>
}
