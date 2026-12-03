import { Link, useLocation, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api, type FeedbackDetail as Detail } from '../../shared/api'
import { ErrorState, Loading, PageHeader } from '../../shared/components'
import { useCardNavigation } from '../../shared/cardNavigation'
import { TelegramLink, TelegramMentions } from '../../shared/TelegramLink'
import { dateTime } from '../../shared/format'
export default function FeedbackDetail() {
  const { id } = useParams()
  const { state } = useLocation()
  const query = useQuery({
    queryKey: ['feedback', id],
    queryFn: ({ signal }) => api<Detail>('/feedback/' + id, { signal }),
  })
  const { returnToList } = useCardNavigation(!query.isPending)
  if (query.isPending) return <Loading />
  if (query.error) return <ErrorState error={query.error} retry={() => void query.refetch()} />
  const f = query.data
  return (
    <>
      <PageHeader back={{ to: state?.from || '/admin/feedback', label: 'К отзывам', onClick: returnToList }} title={f.event_title || 'Отзыв о клубе'} description={dateTime(f.created_at)} />
      <div className="feedback-author">
        <span className="avatar">{(f.full_name || '?').slice(0, 1)}</span>
        <div>
          <strong>
            <TelegramMentions text={f.full_name || 'Участник #' + f.person_id} />
          </strong>
          <small>
            {f.username ? (
              <TelegramLink username={f.username} id={f.telegram_user_id} />
            ) : (
              'Telegram ID ' + f.telegram_user_id
            )}
          </small>
        </div>
      </div>
      <blockquote className="feedback-body">
        <TelegramMentions text={f.text} />
      </blockquote>
      {f.event_id && (
        <Link className="button secondary" to={'/admin/events/' + f.event_id}>
          Перейти к мероприятию
        </Link>
      )}
    </>
  )
}
