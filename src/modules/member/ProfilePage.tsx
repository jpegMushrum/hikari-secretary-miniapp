import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAccessError, memberApi, type MemberProfile } from '../../shared/api'
import { ErrorState, Loading, PageHeader } from '../../shared/components'
import { AppearanceSettings } from '../settings/AppearanceSettings'
import './member.css'

const profileKey = ['member', 'profile']

type Preference = 'feedback_enabled' | 'show_in_event_lists'

function ProfileFields({ profile, fetching }: { profile: MemberProfile; fetching: boolean }) {
  const client = useQueryClient()
  const [draft, setDraft] = useState<Partial<MemberProfile>>({})
  const values = { ...profile, ...draft }
  const save = useMutation({
    mutationFn: () => memberApi('/profile', {
      method: 'PUT',
      body: JSON.stringify({
        full_name: values.full_name?.trim(),
        is_russian_citizen: !!values.is_russian_citizen,
        is_itmo_student: !!values.is_itmo_student,
      }),
    }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: profileKey })
      void client.invalidateQueries({ queryKey: ['member', 'event'] })
      setDraft({})
    },
  })
  const preference = useMutation({
    mutationFn: ({ key, enabled }: { key: Preference; enabled: boolean }) => memberApi<void>('/profile', {
      method: 'PATCH', body: JSON.stringify({ [key]: enabled }),
    }),
    onSuccess: async (_, { key, enabled }) => {
      await client.cancelQueries({ queryKey: profileKey })
      client.setQueryData<MemberProfile>(profileKey, current =>
        current && { ...current, [key]: enabled })
      if (key === 'show_in_event_lists') await client.resetQueries({ queryKey: ['member', 'event'] })
    },
  })
  const busy = save.isPending || preference.isPending
  function toggle(key: Preference, label: string, description?: string) {
    return <button type="button" role="switch" aria-checked={profile[key]} aria-label={label}
      aria-describedby={description} disabled={busy || fetching} onClick={() => preference.mutate({ key, enabled: !profile[key] })}>
      <span>{label}<small>{profile[key] ? 'Включено' : 'Выключено'}</small></span>
      <span className="member-switch" aria-hidden="true" />
    </button>
  }
  function submit(event: FormEvent) {
    event.preventDefault()
    if (!busy && (values.full_name?.trim().length ?? 0) >= 2) save.mutate()
  }
  return (
    <>
      <form className="member-form" onSubmit={submit}>
        <fieldset className="member-profile-fields" disabled={save.isPending}>
          <label>ФИО
            <input value={values.full_name ?? ''} autoComplete="name" required minLength={2} maxLength={160}
              onChange={event => setDraft({ ...draft, full_name: event.target.value })} />
          </label>
          <label className="member-checkbox">
            <input type="checkbox" checked={!!values.is_russian_citizen}
              onChange={event => setDraft({ ...draft, is_russian_citizen: event.target.checked })} />
            Я гражданин РФ
          </label>
          <label className="member-checkbox">
            <input type="checkbox" checked={!!values.is_itmo_student}
              onChange={event => setDraft({ ...draft, is_itmo_student: event.target.checked })} />
            Я студент/сотрудник ИТМО
          </label>
        </fieldset>
        <div className="button-row">
          <button className="button primary" disabled={busy || !Object.keys(draft).length || (values.full_name?.trim().length ?? 0) < 2}>
            {save.isPending ? 'Сохраняем…' : 'Сохранить профиль'}
          </button>
          {save.isSuccess && !Object.keys(draft).length && <span className="muted" role="status">Профиль сохранён</span>}
        </div>
        {save.error && <ErrorState error={save.error} />}
      </form>
      <fieldset className="member-preference">
        <legend>Приватность и уведомления</legend>
        {toggle('show_in_event_lists', 'Показывать меня в списках участников', 'event-list-description')}
        <small id="event-list-description">
          Вы увидите имена и @username записавшихся на встречу участников с открытым профилем.
          Они тоже увидят вас.
        </small>
        {toggle('feedback_enabled', 'Предлагать оставить отзыв после встречи')}
        {preference.error && <ErrorState error={preference.error} />}
      </fieldset>
    </>
  )
}

export default function ProfilePage() {
  const profile = useQuery({
    queryKey: profileKey,
    staleTime: 0,
    refetchOnWindowFocus: true,
    queryFn: ({ signal }) => memberApi<MemberProfile>('/profile', { signal }),
  })
  return (
    <>
      <PageHeader title="Мой профиль" />
      <div className="member-profile">
        {profile.isPending && <Loading />}
        {profile.error && <ErrorState error={profile.error} retry={() => void profile.refetch()} />}
        {profile.data && !isAccessError(profile.error) &&
          <ProfileFields profile={profile.data} fetching={profile.isFetching} />}
        <AppearanceSettings />
      </div>
    </>
  )
}
