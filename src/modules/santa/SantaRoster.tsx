import { useState } from 'react'
import type { ColumnDef } from '@tanstack/react-table'
import { DataTable, useLocalList } from '../../shared/table'
import { attendanceLabels, giftLabels, type AdminView, type Participant } from './model'
import './santa-roster.css'

export const statusLabel = { active: 'Участвует', excluded: 'Исключён', exit_requested: 'Запросил выход' }

export function SantaRoster({ view, open, personName }: {
  view: AdminView; open: (p: Participant) => void; personName: (id: number) => string
}) {
  const [showRecipients, setShowRecipients] = useState(false)
  const recipients = new Map(view.pairs.map(pair => [pair.giver_id, pair.recipient_id]))
  const rows = view.participants.map(person => {
    const recipient = recipients.get(person.person_id)
    return {
      person, id: person.person_id, name: personName(person.person_id), status: statusLabel[person.status],
      attendance: view.season.confirmed ? attendanceLabels[person.attendance] : '—',
      gift: view.season.confirmed ? giftLabels[person.gift] : '—',
      recipient: view.season.confirmed && recipient ? (showRecipients ? personName(recipient) : 'Скрыто') : '—',
    }
  })
  type Row = typeof rows[number]
  type Key = Exclude<keyof Row, 'person'>
  const columns: ColumnDef<Row>[] = [
    { accessorKey: 'id', header: 'ID' },
    { accessorKey: 'name', header: 'Участник', enableHiding: false, cell: ({ row }) => (
      <button type="button" className="santa-person-name" onClick={() => open(row.original.person)}>{row.original.name}</button>
    ) },
    { accessorKey: 'status', header: 'Участие' },
    { accessorKey: 'attendance', header: 'Принесёт подарок' },
    { accessorKey: 'gift', header: 'Готовность подарка' },
    { accessorKey: 'recipient', header: 'Подопечный' },
  ]
  const list = useLocalList('admin_santa', rows, 'name',
    (row, key) => String(row[key as Key]), (a, b) => a.id - b.id)
  return <>
    {view.season.confirmed && <p className="santa-roster-legend">
      <span className="santa-person-ready">Зелёный — подарок готов</span>
      <span className="santa-person-exit">Красный — запрос на выход</span>
    </p>}
    {view.season.confirmed && <button type="button" className="text-button" aria-pressed={showRecipients}
      onClick={() => setShowRecipients(!showRecipients)}>{showRecipients ? 'Скрыть подопечных' : 'Показать подопечных'}</button>}
    <DataTable<Row> columns={columns}
    onRowClick={row => open(row.person)} rowClassName={({ person }) => {
      if (person.status === 'exit_requested') return 'santa-person-row santa-person-exit'
      if (person.status === 'active' && person.gift === 'ready') return 'santa-person-row santa-person-ready'
      return 'santa-person-row'
    }}
    list={list} />
  </>
}
