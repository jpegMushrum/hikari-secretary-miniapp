import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { DataTable } from '../../../shared/table'
import { TelegramMentions } from '../../../shared/TelegramLink'
import type { EventCard } from './model'

type Participants = NonNullable<EventCard['participants']>
const collator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' })

function ParticipantTable({ people }: { people: Participants }) {
  const [sort, setSort] = useState<'display_name' | 'username'>('display_name')
  const [order, setOrder] = useState<'asc' | 'desc'>('asc')
  const [size, setSize] = useState(10)
  const [current, setCurrent] = useState(1)
  const pages = Math.ceil(people.length / size)
  const page = Math.min(current, pages)
  const sorted = [...people].sort((a, b) => {
    const result = collator.compare(a[sort] ?? '', b[sort] ?? '')
    return order === 'asc' ? result : -result
  })
  return <DataTable<Participants[number]> name="Участники предстоящей встречи" columns={[
    { accessorKey: 'display_name', header: 'Участник', enableHiding: false },
    { accessorKey: 'username', header: 'Telegram', cell: ({ row }) => row.original.username
      ? <TelegramMentions text={'@' + row.original.username} /> : '—' },
  ]} list={{
    page, size, sort, order,
    query: { isFetching: false, isPending: false, data: {
      items: sorted.slice((page - 1) * size, page * size),
      page: { number: page, size, total_items: people.length, total_pages: pages },
    } },
    setSort: field => {
      setOrder(field === sort && order === 'asc' ? 'desc' : 'asc')
      setSort(field === 'username' ? 'username' : 'display_name')
      setCurrent(1)
    },
    set: (field, value) => {
      if (field === 'page') setCurrent(Number(value))
      if (field === 'page_size') { setSize(Number(value)); setCurrent(1) }
    },
    reset: () => { setSort('display_name'); setOrder('asc'); setCurrent(1) },
  }} />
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
      <p className="muted">Чтобы видеть участников, включите показ своего профиля в{' '}
        <Link className="text-link" to="/settings">настройках</Link>.
      </p>
    ) : event.participants.length > 0 ? (
      <ParticipantTable people={event.participants} />
    ) : (
      <p className="muted">{event.registration_count ? 'Пока нет участников с открытым профилем.' : 'Пока никто не записался.'}</p>
    )}
  </section>
}
