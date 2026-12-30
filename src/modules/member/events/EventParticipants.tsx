import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { DataTable, useLocalList } from '../../../shared/table'
import { TelegramMentions } from '../../../shared/TelegramLink'
import type { EventCard } from './model'

type Participants = NonNullable<EventCard['participants']>

function ParticipantTable({ people }: { people: Participants }) {
  const list = useLocalList(people, 'display_name', (person, field) =>
    field === 'username' ? person.username ?? '' : person.display_name)
  return <DataTable<Participants[number]> name="Участники предстоящей встречи" columns={[
    { accessorKey: 'display_name', header: 'Участник', enableHiding: false },
    { accessorKey: 'username', header: 'Telegram', cell: ({ row }) => row.original.username
      ? <TelegramMentions text={'@' + row.original.username} /> : '—' },
  ]} list={list} />
}

export function EventParticipants({ event }: { event: EventCard }) {
  const startsAt = Date.parse(event.starts_at)
  const [expiredAt, setExpiredAt] = useState<number>()
  useEffect(() => {
    if (event.registration_count == null || !Number.isFinite(startsAt)) return
    let timer: number
    function checkStart() {
      const remaining = startsAt - Date.now()
      if (remaining <= 0) setExpiredAt(startsAt)
      else timer = window.setTimeout(checkStart, Math.min(remaining, 2_147_483_647))
    }
    checkStart()
    return () => window.clearTimeout(timer)
  }, [startsAt, event.registration_count])
  if (event.registration_count == null || !(startsAt > Date.now()) || expiredAt === startsAt) return null
  return <section className="member-event-actions">
    <h2>Планируют прийти: {event.registration_count}</h2>
    {event.participants == null ? (
      <p className="muted">Чтобы видеть участников, включите показ в списках в разделе{' '}
        <Link className="text-link" to="/profile">«Мой профиль»</Link>.
      </p>
    ) : event.participants.length > 0 ? (
      <ParticipantTable people={event.participants} />
    ) : (
      <p className="muted">{event.registration_count ? 'Пока нет участников с открытым профилем.' : 'Пока никто не записался.'}</p>
    )}
  </section>
}
