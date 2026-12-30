import { Suspense, useEffect, useRef, useState } from 'react'
import { Link, matchPath, Navigate, NavLink, Outlet, useLocation, useMatch, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeftRight, Menu } from 'lucide-react'
import clubLogo from './hikari-logo.svg'
import { modules, memberModules } from './modules'
import { hikariRelease, version } from '../../package.json'
import { adminAccessDenied, isAccessError, memberApi, type MemberIdentity } from '../shared/api'
import { ErrorState, Loading } from '../shared/components'
import { TelegramMentions } from '../shared/TelegramLink'
import { TablePreferencesProvider } from '../shared/tablePreferences'
import { LocalProfiles } from './LocalProfiles'
import { WebMenu } from './WebSession'
import { isWeb } from '../shared/webSession'
import { useSantaVisibility } from '../modules/santa/model'
import { SeasonDeadline } from '../modules/santa/SeasonDeadline'
import { Countdown } from '../shared/Countdown'
import { useMascotVisibility } from '../modules/mascot/model'
import { SectionUpdateVisit, useSectionUpdates } from './sectionUpdates'

export default function Layout({ standalone = false }: { standalone?: boolean }) {
  const client = useQueryClient()
  const location = useLocation()
  const adminRoute = useMatch('/admin/*')
  useEffect(() => {
    if (isWeb()) return
    const tg = window.Telegram?.WebApp
    tg?.ready?.()
    tg?.expand?.()
  }, [])
  const me = useQuery({
    queryKey: ['member', 'me'],
    queryFn: ({ signal }) => memberApi<MemberIdentity>('/me', { signal }),
    retry: false,
    refetchOnWindowFocus: 'always',
    refetchInterval: 60_000,
  })
  const { refetch } = me
  useEffect(() => {
    const refresh = () => void refetch({ cancelRefetch: false })
    window.addEventListener(adminAccessDenied, refresh)
    return () => window.removeEventListener(adminAccessDenied, refresh)
  }, [refetch])
  const previous = useRef(me.data)
  useEffect(() => {
    const before = previous.current
    previous.current = me.data
    if (before?.is_admin && !me.data?.is_admin) {
      // Older admin query keys predate the member namespace.
      client.removeQueries({ predicate: ({ queryKey: [key, scope] }) =>
        key !== 'member' && scope !== 'member' && key !== 'environment' && key !== 'local-inbox' })
      client.getMutationCache().clear()
    } else if (before?.is_superadmin && !me.data?.is_superadmin) {
      client.removeQueries({ queryKey: ['/administrators'] })
    }
  }, [client, me.data])
  if (me.isPending) return <main className="page-content"><Loading /></main>
  if (me.isLoadingError || (me.isRefetchError && isAccessError(me.error))) {
    return <main className="page-content"><ErrorState error={me.error} retry={() => void refetch()} /></main>
  }
  const home = me.data.is_admin ? '/admin/events' : '/events'
  const restricted = adminRoute && modules.some(m => m.superadminOnly && matchPath(m.path, adminRoute.pathname))
  if (location.pathname === '/' || (adminRoute && !me.data.is_admin) || (restricted && !me.data.is_superadmin)) {
    return <Navigate to={home} replace />
  }
  if (standalone) return <Outlet />
  return <ClubLayout me={me.data} adminMode={!!adminRoute} home={home} />
}

function ClubLayout({ me, adminMode, home }: { me: MemberIdentity; adminMode: boolean; home: string }) {
  const [open, setOpen] = useState(false)
  const aside = useRef<HTMLElement>(null),
    menuButton = useRef<HTMLButtonElement>(null)
  const location = useLocation(),
    navigate = useNavigate()
  const santa = useSantaVisibility(adminMode, true)
  const mascot = useMascotVisibility(adminMode, true)
  const seasons = { santa: santa.data, mascot: mascot.data }
  const navigation = (adminMode ? modules : memberModules).filter(m =>
    (!m.superadminOnly || me.is_superadmin) &&
    (m.id === 'santa' || m.id === 'mascot' ? seasons[m.id]?.visible : true))
  const unvisited = navigation.filter(m => !adminMode && (m.id === 'santa' || m.id === 'mascot') && seasons[m.id]?.unvisited)
  const unread = useSectionUpdates(adminMode ? undefined : me.telegram_id, navigation)
  const hasMenuBadge = unread.length > 0 || unvisited.length > 0
  const current = navigation.find((m) =>
    (m.roots || [m.path]).some((path) => matchPath({ path, end: false }, location.pathname)),
  )
  const parentSection = current && !matchPath(current.path, location.pathname) ? current : undefined
  const environment = useQuery({
    queryKey: ['environment'],
    enabled: !isWeb(),
    queryFn: async () => {
      try {
        const r = await fetch('/api/dev/context')
        return r.ok ? ((await r.json()) as { local: boolean; profiles?: { key: string; name: string }[] }) : null
      } catch {
        return null
      }
    },
    staleTime: Infinity,
    retry: false,
  })
  useEffect(() => {
    setOpen(false)
  }, [location.pathname])
  useEffect(() => {
    if (isWeb()) return
    const tg = window.Telegram?.WebApp
    const back = () => {
      const modal = document.querySelector<HTMLDialogElement>('dialog[open]')
      if (modal) {
        modal.dispatchEvent(new Event('cancel', { cancelable: true }))
        return
      }
      const cardBack = document.querySelector<HTMLAnchorElement>('#main-content [data-card-back]')
      if (cardBack) {
        cardBack.click()
        return
      }
      if (window.history.state?.idx > 0) navigate(-1)
      else navigate(current?.path ?? home, { replace: true })
    }
    if (parentSection) {
      tg?.BackButton?.show()
      tg?.BackButton?.onClick(back)
    } else tg?.BackButton?.hide()
    return () => tg?.BackButton?.offClick(back)
  }, [location.pathname, navigate, current, home, parentSection])
  useEffect(() => {
    if (!open) return
    document.body.style.overflow = 'hidden'
    const nodes = () => Array.from(aside.current?.querySelectorAll<HTMLElement>('a,button') || [])
    nodes()[0]?.focus()
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        menuButton.current?.focus()
      }
      if (e.key === 'Tab') {
        const n = nodes(),
          first = n[0],
          last = n[n.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last?.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first?.focus()
        }
      }
    }
    document.addEventListener('keydown', key)
    return () => {
      document.body.style.overflow = ''
      document.removeEventListener('keydown', key)
    }
  }, [open])
  const drawerToggle = (
    <button
      ref={menuButton}
      className="icon-button mobile-only menu-toggle"
      aria-label={hasMenuBadge ? 'Открыть меню, есть обновления' : 'Открыть меню'}
      aria-controls="navigation"
      aria-expanded={open}
      onClick={() => setOpen(true)}
    >
      <Menu size={22} />
      {hasMenuBadge && <span className="season-new" aria-hidden="true" />}
    </button>
  )
  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        К содержимому
      </a>
      {open && (
        <button
          className="drawer-backdrop"
          aria-label="Закрыть меню"
          onClick={() => {
            setOpen(false)
            menuButton.current?.focus()
          }}
        />
      )}
      <aside
        className={'sidebar ' + (open ? 'is-open' : '')}
        ref={aside}
        id="navigation"
        aria-label="Навигация клуба"
      >
        <img className="club-logo" src={clubLogo} width={535} height={313} alt="Hikari" />
        {adminMode && <div className="navigation-label">УПРАВЛЕНИЕ КЛУБОМ</div>}
        <nav>
          {navigation.map((m) => (
            <NavLink
              key={m.id}
              to={m.path}
              className={() => 'nav-item ' + (current?.id === m.id ? 'active' : '')}
            >
              <m.icon size={20} strokeWidth={1.7} />
              <span>{m.label}{m.id === 'santa' && santa.data?.visible && (
                <SeasonDeadline season={santa.data} />
              )}{m.id === 'mascot' && mascot.data?.submission_until && (
                <Countdown until={mascot.data.submission_until} label="До закрытия формы" />
              )}</span>
              {(unread.includes(m.id) || unvisited.includes(m)) && (
                <span className="season-new" role="img" aria-label={unread.includes(m.id) ? 'Обновление раздела' : 'Новый сезон'} />
              )}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          {environment.data?.local && <>
            <span className="dev-label">Локальный стенд</span>
            <LocalProfiles profiles={environment.data.profiles ?? []} />
          </>}
          {me.is_admin && (
            <Link className="nav-item" to={adminMode ? '/events' : '/admin/events'}>
              <ArrowLeftRight size={20} strokeWidth={1.7} />
              {adminMode ? 'Режим участника' : 'Режим администратора'}
            </Link>
          )}
          {isWeb() && <WebMenu bot={me.bot_username} />}
          <p className="release-caption">
            {me.support_admin_username && (
              <span className="support-contact">
                Поддержка: <TelegramMentions text={'@' + me.support_admin_username} />
              </span>
            )}
            Hikari Secretary ·{' '}
            <time dateTime={hikariRelease.date}>
              {hikariRelease.date.split('-').reverse().join('.')}
            </time>
            <br />
            Бот {hikariRelease.bot} · Backend {hikariRelease.backend} · Miniapp {version}
          </p>
          <div className="identity">
            <span className="avatar">{me.first_name?.slice(0, 1) || 'H'}</span>
            <div>
              <strong>{me.first_name || 'Hikari'}</strong>
              <small>{adminMode ? (me.is_superadmin ? 'Суперадминистратор' : 'Администратор') : 'Участник'}</small>
            </div>
          </div>
        </div>
      </aside>
      <div className="workspace">
        {parentSection && (
          <header className="topbar">
            <div>
              {drawerToggle}
              <Link className="breadcrumb" to={parentSection.path}>
                {parentSection.label}
              </Link>
            </div>
          </header>
        )}
        <main id="main-content" className="page-content">
            {!parentSection && drawerToggle}
            <TablePreferencesProvider key={me.telegram_id} user={me.telegram_id}>
              <Suspense fallback={<Loading />}>
                <Outlet context={{ local: environment.data?.local === true }} />
                {current?.updateVersion && unread.includes(current.id) &&
                  matchPath(current.path, location.pathname) &&
                  <SectionUpdateVisit user={me.telegram_id} panel={current} />}
              </Suspense>
            </TablePreferencesProvider>
        </main>
      </div>
    </div>
  )
}
