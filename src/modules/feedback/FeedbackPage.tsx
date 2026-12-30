import { DateRangeFilters } from '../../shared/DateRangeFilters'
import { Link, useLocation } from 'react-router-dom'
import type { ColumnDef } from '@tanstack/react-table'
import type { Feedback } from '../../shared/api'
import { PageHeader, SearchInput, SelectFilter } from '../../shared/components'
import { DataTable, useList } from '../../shared/table'
import { useCardNavigation } from '../../shared/cardNavigation'
import { dateTime } from '../../shared/format'
import { TelegramMentions } from '../../shared/TelegramLink'
import './feedback-preview.css'
export default function FeedbackPage() {
  const location = useLocation()
  const params = new URLSearchParams(location.search)
  const scopedIds = ['event_id', 'author_id'].filter((key) =>
    /^\+?0*[1-9]\d*$/.test(params.get(key) || ''),
  )
  const list = useList<Feedback>('/feedback', { table: 'admin_feedback', sort: 'created_at', order: 'desc' }, [
    'kind',
    'search',
    ...scopedIds,
    'from',
    'to',
  ])
  const { openCard } = useCardNavigation(!list.query.isPending)
  const columns: ColumnDef<Feedback, unknown>[] = [
    { accessorKey: 'id', header: 'ID' },
    {
      accessorKey: 'text',
      header: 'Отзыв',
      enableHiding: false,
      cell: ({ row }) => (
        <div className="feedback-preview-cell">
          <span className="feedback-preview">
            <TelegramMentions text={row.original.text} />
          </span>
          <Link
            className="feedback-open"
            aria-label={'Открыть отзыв №' + row.original.id}
            to={'/admin/feedback/' + row.original.id}
            onClick={openCard}
          >
            →
          </Link>
        </div>
      ),
    },
    {
      accessorKey: 'event_id',
      meta: { sortField: 'event_title' },
      header: 'О чём',
      cell: ({ row }) =>
        row.original.event_id ? (
          <Link className="text-link" to={'/admin/events/' + row.original.event_id}>
            {row.original.event_title || 'Мероприятие #' + row.original.event_id}
          </Link>
        ) : (
          <span className="muted">О клубе в целом</span>
        ),
    },
    {
      accessorKey: 'author_name',
      header: 'Участник',
      cell: ({ row }) => <TelegramMentions text={row.original.author_name} />,
    },
    { accessorKey: 'created_at', header: 'Дата', cell: (i) => dateTime(i.getValue() as string) },
  ]
  return (
    <>
      <PageHeader
        title="Отзывы"
        description="После посещения бот спросил: «Хотите оставить обратную связь?»"
      />
      <div className="toolbar">
        <SelectFilter
          label="Тип отзыва"
          value={list.params.get('kind') || ''}
          onChange={(v) => list.set('kind', v)}
          options={[
            ['', 'Все отзывы'],
            ['event', 'О мероприятии'],
            ['general', 'О клубе'],
          ]}
        />
        <SearchInput
          placeholder="Мероприятие, участник или ID"
          value={list.params.get('search') || ''}
          onChange={(value) => list.set('search', value)}
        />
        {scopedIds.map((key) => (
          <span className="muted" key={key}>
            {key === 'event_id' ? 'Мероприятие' : 'Участник'} #{params.get(key)}
          </span>
        ))}
      </div>
      <DateRangeFilters
        startLabel="Отзывы с"
        from={list.params.get('from')}
        to={list.params.get('to')}
        onFrom={value => list.set('from', value)}
        onTo={value => list.set('to', value)}
        onReset={list.reset}
      />
      <DataTable columns={columns} list={list} />
    </>
  )
}
