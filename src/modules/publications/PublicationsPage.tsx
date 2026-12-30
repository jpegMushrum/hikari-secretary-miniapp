import { Link, useLocation, useSearchParams } from 'react-router-dom'
import type { ColumnDef } from '@tanstack/react-table'
import { DataTable, useList } from '../../shared/table'
import { PageHeader, SelectFilter, Status } from '../../shared/components'
import { dateTime } from '../../shared/format'
import { useCardNavigation } from '../../shared/cardNavigation'
import { RepostQueue, useRepostQueue } from './Reposts'

type Item = {
  id: number
  text: string
  status: string
  created_at: string
  scheduled_at: string | null
}
export default function PublicationsPage() {
  const location = useLocation(),
    list = useList<Item>('/publications', { table: 'admin_publications', sort: 'created_at', order: 'desc' }, ['status'])
  const [params, setParams] = useSearchParams()
  const showQueue = params.get('view') === 'reposts'
  const queue = useRepostQueue(showQueue)
  const { openCard } = useCardNavigation(!list.query.isPending && (!showQueue || !queue.isPending))
  const columns: ColumnDef<Item, unknown>[] = [
    { accessorKey: 'id', header: 'ID' },
    {
      id: 'text',
      accessorKey: 'text',
      header: 'Анонс',
      enableHiding: false,
      cell: ({ row }) => (
        <Link
          className="feedback-preview"
          to={'/admin/publications/' + row.original.id}
          onClick={openCard}
        >
          {row.original.text || 'Анонс #' + row.original.id}
        </Link>
      ),
    },
    {
      accessorKey: 'status',
      header: 'Статус',
      cell: (i) => <Status value={i.getValue() as string} />,
    },
    { accessorKey: 'created_at', header: 'Получен', cell: (i) => dateTime(i.getValue() as string) },
    {
      accessorKey: 'scheduled_at',
      header: 'Публикация',
      cell: (i) => dateTime(i.getValue() as string | null),
    },
  ]
  return (
    <>
      <PageHeader back={{ to: '/admin/events', label: 'К мероприятиям' }}
        title="Анонсы и черновики"
        description="Отправьте или перешлите анонс боту. В ответ он предложит открыть черновик здесь или продолжить в чате."
      />
      <details
        className="publication-preview"
        open={showQueue}
        onToggle={e => {
          const open = e.currentTarget.open
          if (open === showQueue) return
          const next = new URLSearchParams(params)
          if (open) next.set('view', 'reposts')
          else next.delete('view')
          setParams(next, { replace: true, state: location.state })
        }}
      >
        <summary>Очередь репостов</summary>
        {showQueue && <RepostQueue queue={queue} openCard={openCard} />}
      </details>
      <div className="toolbar">
        <SelectFilter
          label="Статус публикации"
          value={list.params.get('status') || ''}
          onChange={(v) => list.set('status', v)}
          options={[
            ['', 'Все'],
            ['draft', 'Черновики'],
            ['scheduled', 'В очереди'],
            ['sent', 'Опубликованы'],
            ['failed', 'С ошибками'],
            ['cancelled', 'Отменены'],
          ]}
        />
      </div>
      <DataTable columns={columns} list={list} />
    </>
  )
}
