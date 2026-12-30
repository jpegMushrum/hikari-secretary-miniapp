import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { api, type Account, type AdminGrant, type Page, type Person } from '../../shared/api'
import { ErrorState, Loading, PageHeader, SearchInput } from '../../shared/components'
import { dateTime } from '../../shared/format'
import { DataTable, useLocalList } from '../../shared/table'
import { TelegramLink } from '../../shared/TelegramLink'
import { MemberModal } from '../member/MemberModal'
import './administrators.css'

type Change = { account: Account; method: 'PUT' | 'DELETE' }
const endpoint = '/administrators'
const name = (user: Account) => user.full_name || user.display_name || 'Без имени'
const role = (user: AdminGrant) => user.is_superadmin ? 'Суперадминистратор' : 'Администратор'

function Contact({ user }: { user: Account }) {
  return <div className="admin-contact">
    <TelegramLink username={user.username} id={user.telegram_user_id} />
    <small className="muted">ID {user.telegram_user_id}</small>
  </div>
}

function FindPerson({ admins, select }: { admins: AdminGrant[]; select: (person: Person) => void }) {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const params = new URLSearchParams({
    page: String(page), page_size: '10', sort: 'name', order: 'asc', search: search.trim(),
  }).toString()
  const people = useQuery({
    queryKey: ['/people', params],
    queryFn: ({ signal }) => api<Page<Person>>('/people?' + params, { signal }),
    enabled: !!search.trim(),
  })
  return <div className="admin-lookup">
    <SearchInput value={search} onChange={value => { setSearch(value); setPage(1) }} placeholder="Имя, @username или ID" />
    {search.trim() && (people.isPending ? <Loading /> : people.error
      ? <ErrorState error={people.error} retry={() => void people.refetch()} />
      : <>
        {!people.data.items.length && <p className="muted" role="status">Никого не нашли</p>}
        <ul>
          {people.data.items.map(person => <li key={person.telegram_user_id}>
            <div><strong>{name(person)}</strong><Contact user={person} /></div>
            {admins.some(admin => admin.telegram_user_id === person.telegram_user_id)
              ? <span className="muted">Уже администратор</span>
              : <button type="button" className="button secondary" onClick={() => select(person)}>Выбрать</button>}
          </li>)}
        </ul>
        {people.data.page.total_pages > 1 && <div className="button-row">
          <button className="icon-button" aria-label="Предыдущая страница" disabled={page === 1}
            onClick={() => setPage(page - 1)}><ChevronLeft size={19} /></button>
          <span>{page} / {people.data.page.total_pages}</span>
          <button className="icon-button" aria-label="Следующая страница" disabled={page >= people.data.page.total_pages}
            onClick={() => setPage(page + 1)}><ChevronRight size={19} /></button>
        </div>}
      </>)}
  </div>
}

export default function AdministratorsPage() {
  const client = useQueryClient()
  const [dialog, setDialog] = useState<'search' | Change>()
  const admins = useQuery({
    queryKey: [endpoint],
    queryFn: ({ signal }) => api<{ items: AdminGrant[] }>(endpoint, { signal }),
    staleTime: 0,
    refetchOnWindowFocus: true,
  })
  const change = useMutation({
    mutationFn: ({ account, method }: Change) => api<void>(endpoint + '/' + account.telegram_user_id, { method }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: [endpoint] })
      setDialog(undefined)
    },
  })
  const items = admins.data?.items ?? []
  const list = useLocalList('admin_administrators', items, 'name', (admin, field) => {
    switch (field) {
      case 'username': return admin.username || String(admin.telegram_user_id)
      case 'role': return role(admin)
      case 'granted_at': return admin.granted_at ?? ''
      default: return name(admin)
    }
  })
  function open(next: 'search' | Change) {
    change.reset()
    setDialog(next)
  }
  const close = () => setDialog(undefined)
  const selected = dialog && dialog !== 'search' ? dialog : undefined
  const grant = selected?.method === 'PUT'
  const existing = items.find(admin => admin.telegram_user_id === selected?.account.telegram_user_id)
  const outdated = grant ? !!existing : !existing || existing.is_superadmin
  const listError = admins.error && <ErrorState error={admins.error} retry={() => void admins.refetch()} />

  return <>
    <PageHeader className="administrators-heading" title="Администраторы" action={
      <button className="button primary" disabled={!admins.isSuccess || admins.isFetching}
        onClick={() => open('search')}>Добавить администратора</button>
    } />
    {change.isSuccess && <p className="admin-success" role="status">{change.variables.method === 'PUT' ? 'Администратор добавлен.' : 'Права сняты.'}</p>}
    {admins.isPending ? <Loading /> : listError
      ? !dialog && listError
      : <DataTable<AdminGrant> list={list} columns={[
        { id: 'name', accessorFn: name, header: 'ФИО', enableHiding: false },
        { accessorKey: 'username', header: 'Telegram', cell: ({ row }) => <Contact user={row.original} /> },
        { id: 'role', accessorFn: role, header: 'Роль' },
        { accessorKey: 'granted_at', header: 'Дата назначения', cell: ({ row }) => dateTime(row.original.granted_at) },
        { id: 'action', header: 'Действия', enableHiding: false, cell: ({ row }) => !row.original.is_superadmin &&
          <button className="text-button" disabled={admins.isFetching}
            onClick={() => open({ account: row.original, method: 'DELETE' })}>Снять права</button> },
      ]} />}
    {dialog === 'search' && <MemberModal title="Добавить администратора" onClose={close}>
      {listError}
      <FindPerson admins={items} select={account => open({ account, method: 'PUT' })} />
    </MemberModal>}
    {selected && <MemberModal title={grant ? 'Назначить администратором?' : 'Снять права администратора?'}
      onClose={close} busy={change.isPending}>
      <div className="member-form">
        <div><strong>{name(selected.account)}</strong><Contact user={selected.account} /></div>
        {listError || (outdated && !change.isPending && <p role="alert">Список администраторов изменился. Выберите пользователя заново.</p>)}
        {change.error && <ErrorState error={change.error} />}
        <div className="button-row">
          <button className="button secondary" disabled={change.isPending} onClick={close}>Отмена</button>
          <button className="button primary" disabled={change.isPending || !admins.isSuccess || admins.isFetching || outdated}
            onClick={() => change.mutate(selected)}>{grant ? 'Назначить' : 'Снять права'}</button>
        </div>
      </div>
    </MemberModal>}
  </>
}
