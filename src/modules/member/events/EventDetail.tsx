import { useCardNavigation } from '../../../shared/cardNavigation'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ReminderPicker } from './ReminderPicker'
import { EventParticipants } from './EventParticipants'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation, useParams } from 'react-router-dom'
import { ApiError, memberApi } from '../../../shared/api'
import { ErrorState, Loading, PageHeader, Status } from '../../../shared/components'
import { dateTime } from '../../../shared/format'
import { TelegramMentions } from '../../../shared/TelegramLink'
import { PublicationPreview, safeLink } from '../../publications/PublicationPreview'
import { FeedbackDialog } from '../FeedbackDialog'
import { MemberModal } from '../MemberModal'
import { RegistrationDialog } from './RegistrationDialog'
import { personalStatuses, type EventCard, type RegistrationProfile } from './model'
import './events.css'

export default function MemberEventDetail() {
  const { id = '' } = useParams()
  return <EventPage key={id} id={id} />
}

function EventPage({ id }: { id: string }) {
  const [firstVisitAdmin, setFirstVisitAdmin] = useState<string | null>(null)
  const { state } = useLocation()
  const from =
    typeof state?.from === 'string' && /^\/events(?:\?|$)/.test(state.from) ? state.from : '/events'
  const event = useQuery({
    queryKey: ['member', 'event', id],
    queryFn: ({ signal }) => memberApi<EventCard>('/events/' + id, { signal }),
    refetchInterval: 30000,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
  })
  const { returnToList } = useCardNavigation(!event.isPending)
  const accessLost = event.error instanceof ApiError && [401, 403, 404].includes(event.error.status)
  return (
    <>
      {(event.isPending || event.error) && <PageHeader title="Мероприятие" back={{ to: from, label: 'К мероприятиям', onClick: returnToList }} />}
      {event.isPending ? (
        <Loading />
      ) : event.error ? (
        <ErrorState error={event.error} retry={() => void event.refetch()} />
      ) : (
        <MemberEvent returnToList={returnToList} from={from} event={event.data} onFirstVisit={setFirstVisitAdmin} />
      )}
      {firstVisitAdmin && !accessLost && (
        <MemberModal title="Вы зарегистрированы" onClose={() => setFirstVisitAdmin(null)}>
          <p>
            Перед первой встречей обязательно напишите администратору{' '}
            <TelegramMentions text={'@' + firstVisitAdmin} /> в личные сообщения.
            Для оформления пропуска понадобятся ваши персональные данные.
          </p>
          <p>В дальнейшем при записи на встречу регистрация пройдёт автоматически. Повторно писать администратору не нужно.</p>
        </MemberModal>
      )}
    </>
  )
}

function RegistrationToast({ message }: { message: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // The first-visit dialog can open in the same commit. Show the toast above it.
    const frame = requestAnimationFrame(() => ref.current?.showPopover?.())
    return () => cancelAnimationFrame(frame)
  }, [])
  return createPortal(
    <div ref={ref} popover="manual" className="success-toast" role="status">{message}</div>,
    document.body,
  )
}

function MemberEvent({ event, from, returnToList, onFirstVisit }: { returnToList: ReturnType<typeof useCardNavigation>['returnToList']; from: string; event: EventCard; onFirstVisit: (username: string) => void }) {
  const client = useQueryClient()
  const [registration, setRegistration] = useState<{ minutes: number | null } | null>(null)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [feedbackSent, setFeedbackSent] = useState(false)
  const [registrationNotice, setRegistrationNotice] = useState<string | null>(null)
  useEffect(() => {
    if (!registrationNotice) return
    const timer = window.setTimeout(() => setRegistrationNotice(null), 2000)
    return () => window.clearTimeout(timer)
  }, [registrationNotice])
  const base = '/events/' + event.id
  const change = useMutation({
    mutationFn: ({ path, method, body }: { path: string; method: string; body?: object }) =>
      memberApi<{ first_visit_admin_username?: string } | void>(base + path, {
        method,
        ...(body && { body: JSON.stringify(body) }),
      }),
    onSuccess: (result, { path, method }) => {
      if (path === '/registration') setRegistrationNotice(method === 'POST' ? 'Вы зарегистрированы' : 'Регистрация отменена')
      setRegistration(null)
      if (result?.first_visit_admin_username) onFirstVisit(result.first_visit_admin_username)
    },
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ['member', 'event', String(event.id)] }),
        client.invalidateQueries({ queryKey: ['member', '/events'] }),
        client.invalidateQueries({ queryKey: ['member', 'profile'] }),
      ]),
  })
  const register = (minutes: number | null, profile?: RegistrationProfile) => {
    change.mutate({
      path: '/registration',
      method: 'POST',
      body: { reminder_offset_minutes: minutes, profile },
    })
  }
  const reminder = useMutation({
    mutationFn: (minutes: number | null) =>
      memberApi<void>(event.can_manage_registration ? base + '/registration' : '/profile', {
        method: 'PATCH',
        body: JSON.stringify({ reminder_offset_minutes: minutes }),
      }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ['member', 'event'] }),
        client.invalidateQueries({ queryKey: ['member', 'profile'] }),
      ]),
  })
  const preferred = event.preferred_reminder_offset_minutes
  const availablePreference =
    preferred !== null && event.reminder_options.includes(preferred) ? preferred : null
  const minutes = reminder.isPending
    ? reminder.variables
    : event.can_manage_registration
      ? event.reminder_offset_minutes
      : availablePreference
  const busy = change.isPending || reminder.isPending
  function startRegistration() {
    if (event.profile_complete) {
      register(minutes)
    } else {
      change.reset()
      setRegistration({ minutes })
    }
  }
  const announcementURL = safeLink(event.announcement_url)
  return (
    <>
      <PageHeader
        className="event-detail-heading"
        back={{ to: from, label: 'К мероприятиям', onClick: returnToList }}
        title={event.title}
        description={`С ${dateTime(event.starts_at)} До ${dateTime(event.ends_at)}`}
        action={<Status value={event.status} />}
      />
      <p className="member-personal-status">
        Статус: <strong className={'status-' + event.personal_status}>{personalStatuses[event.personal_status]}</strong>
      </p>
      {event.announcement && (
        <PublicationPreview publication={event.announcement} memberEventId={event.id} />
      )}
      {announcementURL && (
        <a className="text-link" href={announcementURL} target="_blank" rel="noopener noreferrer">
          Открыть в Telegram ↗
        </a>
      )}
      {(event.can_register || event.can_manage_registration) && (
        <section className="member-event-actions member-registration">
          <div className="member-registration-controls">
            <button
              className={'button registration-action ' + (event.can_manage_registration ? 'secondary' : 'primary')}
              disabled={busy}
              onClick={event.can_manage_registration
                ? () => change.mutate({ path: '/registration', method: 'DELETE' })
                : startRegistration}
            >
              <span>{event.can_manage_registration ? 'Отменить регистрацию' : 'Зарегистрироваться'}</span>
            </button>
            <ReminderPicker value={minutes} options={event.reminder_options} disabled={busy}
              onChange={(offset) => reminder.mutate(offset)} />
          </div>
          {reminder.error && <ErrorState error={reminder.error} />}
        </section>
      )}
      {registrationNotice && <RegistrationToast key={registrationNotice} message={registrationNotice} />}
      {event.can_mark_attendance && (
        <section className="member-event-actions">
          <h2>Вы были на встрече?</h2>
          <div className="button-row">
            {[true, false].map((attended) => (
              <button
                key={String(attended)}
                className="button secondary"
                disabled={change.isPending}
                onClick={() =>
                  change.mutate({ path: '/attendance', method: 'PUT', body: { attended } })
                }
              >
                {attended ? 'Да, был' : 'Нет, не был'}
              </button>
            ))}
          </div>
        </section>
      )}
      {!registration && change.error && <ErrorState error={change.error} />}
      <EventParticipants event={event} />
      {event.can_leave_feedback && (
        <div className="detail-actions">
          <button
            className="button secondary"
            onClick={() => {
              setFeedbackSent(false)
              setFeedbackOpen(true)
            }}
          >
            Оставить отзыв
          </button>
          {feedbackSent && (
            <span className="muted" role="status">
              Отзыв сохранён
            </span>
          )}
        </div>
      )}
      {registration && (
        <RegistrationDialog
          busy={change.isPending}
          error={change.error}
          onClose={() => {
            setRegistration(null)
            change.reset()
          }}
          onSave={(profile) => register(registration.minutes, profile)}
        />
      )}
      {feedbackOpen && (
        <FeedbackDialog
          onClose={() => setFeedbackOpen(false)}
          eventId={event.id}
          onSent={() => {
            setFeedbackOpen(false)
            setFeedbackSent(true)
          }}
        />
      )}
    </>
  )
}
