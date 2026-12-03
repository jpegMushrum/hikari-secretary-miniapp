import { useState, type FormEvent } from 'react'
import { useParams, useLocation, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api, type Publication } from '../../shared/api'
import { PageHeader, Loading, ErrorState, Status } from '../../shared/components'
import { useCardNavigation } from '../../shared/cardNavigation'
import { PublicationPreview } from './PublicationPreview'
import { EventScheduleFields } from '../events/EventTemplates'
import { dateTime, moscowInput } from '../../shared/format'
import {
  DraftForwards,
  PublicationReposts,
  DeliverySummary,
  plannedPayload,
  type DraftForwardRow,
} from './Reposts'

export default function PublicationDetail() {
  const { id } = useParams(),
    location = useLocation()
  const query = useQuery({
    queryKey: ['publication', id],
    queryFn: ({ signal }) => api<Publication>('/publications/' + id, { signal }),
    refetchOnWindowFocus: false,
    refetchInterval: (q) =>
      q.state.data?.status === 'scheduled' ||
      q.state.data?.reposts?.some((r) => ['pending', 'publishing', 'retry'].includes(r.status))
        ? 3000
        : false,
  })
  const { returnToList } = useCardNavigation(!query.isPending)
  const back = { to: location.state?.from || '/admin/events/drafts', label: 'Назад к списку', onClick: returnToList }
  return (
    <>
      <PageHeader back={back}
        title={'Анонс #' + id}
        description="Текст и оформление подготовлены в Telegram."
        action={query.data && <Status value={query.data.status}
          label={query.data.delivery_mode === 'admin_dm' && query.data.status === 'sent' ? 'Отправлено' : undefined} />}
      />
      {query.isPending ? <Loading /> : query.error ? (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      ) : <div className="publication-workspace">
        <section>
          <h2>Предпросмотр</h2>
          <PublicationPreview publication={query.data} />
          <p className="footnote">
            Содержимое сохраняется в исходном формате. Отображение в Telegram может отличаться.
          </p>
        </section>
        <Settings key={query.data.id + ':' + query.data.status} publication={query.data} />
      </div>}
    </>
  )
}

function Settings({ publication: p }: { publication: Publication }) {
  const client = useQueryClient()
  const [deliveryMode, setDeliveryMode] = useState(
    p.delivery_mode ?? (p.deliveries.length ? 'separate' : 'forward'),
  )
  const privateDelivery = deliveryMode === 'admin_dm'
  const targets = useQuery({
    queryKey: ['targets'],
    enabled: p.status === 'draft' && !privateDelivery,
    queryFn: ({ signal }) => api<{ key: string; name: string }[]>('/targets', { signal }),
  })
  const [selected, setSelected] = useState(() => p.delivery_mode === 'admin_dm' ? [] : p.deliveries.map((d) => d.target_key)),
    [event, setEvent] = useState(!!p.event)
  const [reposts, setReposts] = useState<DraftForwardRow[]>(() =>
    (p.reposts ?? []).map((r) => ({
      key: String(r.id),
      target_key: r.target_key,
      when: moscowInput(r.scheduled_at),
    })),
  )
  const [title, setTitle] = useState(p.event?.title || ''),
    [starts, setStarts] = useState(moscowInput(p.event?.starts_at)),
    [ends, setEnds] = useState(moscowInput(p.event?.ends_at))
  const [mode, setMode] = useState('draft'),
    [applyingTemplate, setApplyingTemplate] = useState(false),
    [when, setWhen] = useState(''),
    [notice, setNotice] = useState(''),
    [confirmCancel, setConfirmCancel] = useState(false)
  const mutation = useMutation({
    mutationFn: async ({ starts, ends }: { starts: string; ends: string }) => {
      setNotice('')
      const start = new Date(starts + ':00+03:00'),
        end = new Date(ends + ':00+03:00')
      if (event && (!title.trim() || !starts || !ends || start <= new Date() || end <= start))
        throw new Error('Укажите название, будущее начало и окончание позже начала.')
      if (mode !== 'draft' && !privateDelivery && !selected.length)
        throw new Error('Выберите хотя бы одно место публикации.')
      const planned = mode === 'later' ? new Date(when + ':00+03:00') : new Date()
      if (mode === 'later' && (!when || planned <= new Date()))
        throw new Error('Выберите будущее время публикации.')
      if (mode !== 'draft' && event && planned >= start)
        throw new Error('Анонс должен выйти раньше начала мероприятия.')
      if (deliveryMode === 'forward' && reposts.length && selected.length !== 1)
        throw new Error('Выберите чат для оригинала.')
      await api('/publications/' + p.id + '/settings', {
        method: 'PUT',
        body: JSON.stringify({
          target_keys: privateDelivery ? [] : selected,
          delivery_mode: deliveryMode,
          reposts:
            deliveryMode === 'forward'
              ? plannedPayload(reposts, mode === 'draft' ? undefined : planned)
              : [],
          ...(event
            ? {
                event: {
                  title: title.trim(),
                  starts_at: starts + ':00+03:00',
                  ends_at: ends + ':00+03:00',
                },
              }
            : {}),
        }),
      })
      if (mode !== 'draft') {
        setNotice('Настройки сохранены. Ставим публикацию в очередь…')
        try {
          await api('/publications/' + p.id + '/schedule', {
            method: 'POST',
            body: JSON.stringify({
              expected_delivery_mode: deliveryMode,
              ...(mode === 'later' && { scheduled_at: when + ':00+03:00' }),
            }),
          })
        } catch (error) {
          setNotice(
            'Настройки сохранены. Не удалось подтвердить постановку в очередь — проверьте статус публикации.',
          )
          throw error
        }
      }
    },
    onSuccess: () => {
      setNotice(mode === 'draft' ? 'Настройки сохранены' : 'Публикация поставлена в очередь')
      void client.invalidateQueries()
    },
    onError: () => {
      void client.invalidateQueries({ queryKey: ['publication'] })
    },
  })
  const cancel = useMutation({
    mutationFn: () => api('/publications/' + p.id + '/cancel', { method: 'POST' }),
    onSuccess: () => {
      setConfirmCancel(false)
      void client.invalidateQueries()
    },
  })
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (applyingTemplate) return
    const data = new FormData(e.currentTarget)
    const dates = {
      starts: String(data.get('starts_at') ?? starts),
      ends: String(data.get('ends_at') ?? ends),
    }
    setStarts(dates.starts)
    setEnds(dates.ends)
    mutation.mutate(dates)
  }
  if (p.status !== 'draft')
    return (
      <section className="publication-dispatch">
        <h2>Отправка</h2>
        {!p.deliveries.length && <p>{dateTime(p.scheduled_at)}</p>}
        {p.deliveries.map((d) => (
          <DeliverySummary
            key={d.target_key}
            item={d}
            time={d.published_at ?? p.scheduled_at}
            originalUrl={privateDelivery ? null : d.url}
            sentLabel={privateDelivery ? 'Отправлено' : undefined}
          />
        ))}
        {!privateDelivery && <PublicationReposts publication={p} />}
        {p.status === 'scheduled' && (
          <>
            <button className="button secondary" onClick={() => setConfirmCancel(true)}>
              Отменить публикацию
            </button>
            {confirmCancel && (
              <div className="notice">
                <p>
                  Отменить отправку анонса? Само мероприятие останется доступным в списке
                  мероприятий.
                </p>
                <button
                  className="button primary"
                  disabled={cancel.isPending}
                  onClick={() => cancel.mutate()}
                >
                  Подтвердить отмену
                </button>
                <button className="text-button" onClick={() => setConfirmCancel(false)}>
                  Оставить
                </button>
              </div>
            )}
          </>
        )}
        {cancel.error && <ErrorState error={cancel.error} />}
        <Link className="text-link" to="/admin/events">
          К мероприятиям →
        </Link>
      </section>
    )
  return (
    <form className="editor-form" onSubmit={submit}>
      <h2>Настройки</h2>
      <fieldset disabled={mutation.isPending} className="settings-fields">
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={event}
            disabled={!!p.event}
            onChange={(e) => setEvent(e.target.checked)}
          />
          Регистрация на мероприятие
        </label>
        {event && (
          <EventScheduleFields
            title={title}
            starts={starts}
            ends={ends}
            setTitle={setTitle}
            setStarts={setStarts}
            setEnds={setEnds}
            setBusy={setApplyingTemplate}
          />
        )}
        <label>
          Тип рассылки
          <select
            value={deliveryMode}
            onChange={(e) => {
              const next = e.target.value as typeof deliveryMode
              setDeliveryMode(next)
              if (next === 'forward') setSelected((current) => current.slice(0, 1))
            }}
          >
            <option value="admin_dm">Отправить мне в Telegram</option>
            <option value="forward">Один пост с репостами</option>
            <option value="separate">Отдельный пост в каждом чате</option>
          </select>
        </label>
        {!privateDelivery && <fieldset>
          <legend>Где опубликовать</legend>
          {targets.data?.map((t) => (
            <label className="checkbox-label" key={t.key}>
              <input
                type={deliveryMode === 'forward' ? 'radio' : 'checkbox'}
                name={deliveryMode === 'forward' ? 'original-target' : undefined}
                checked={selected.includes(t.key)}
                onChange={(e) =>
                  setSelected((current) =>
                    deliveryMode === 'forward'
                      ? [t.key]
                      : e.target.checked
                        ? [...current, t.key]
                        : current.filter((k) => k !== t.key),
                  )
                }
              />
              {t.name}
            </label>
          ))}
          {targets.error && (
            <ErrorState error={targets.error} retry={() => void targets.refetch()} />
          )}
        </fieldset>}
        {deliveryMode === 'forward' && (
          <DraftForwards items={reposts} set={setReposts} targets={targets.data ?? []} />
        )}
        <label>
          {privateDelivery ? 'Когда отправить' : 'Когда опубликовать'}
          <select value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="draft">Пока сохранить черновик</option>
            <option value="now">Сразу после подтверждения</option>
            <option value="later">В выбранное время</option>
          </select>
        </label>
        {mode === 'later' && (
          <label>
            Публикация · Москва
            <input
              required
              type="datetime-local"
              value={when}
              onChange={(e) => setWhen(e.target.value)}
            />
          </label>
        )}
        <button
          className="button primary"
          disabled={mutation.isPending || applyingTemplate || (!privateDelivery && (targets.isPending || !!targets.error))}
        >
          {mutation.isPending
            ? 'Сохраняем…'
            : mode === 'draft'
              ? 'Сохранить настройки'
              : mode === 'now'
                ? (privateDelivery ? 'Отправить в Telegram' : 'Подтвердить публикацию')
                : 'Запланировать'}
        </button>
      </fieldset>
      {notice && (
        <p role="status" className="muted">
          {notice}
        </p>
      )}
      {mutation.error && <ErrorState error={mutation.error} />}
      <p className="footnote">
        Чтобы настроить этот черновик в Telegram, нажмите «Остаться в чате» под сообщением бота.
      </p>
    </form>
  )
}
