import { useLayoutEffect, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Bot, LogOut, Send } from 'lucide-react'
import { logout } from '../shared/api'
import { watchWebSession } from '../shared/webSession'
import clubLogo from './hikari-logo.svg'
import './webSession.css'

function loginError(code: string | null) {
  switch (code) {
    case 'denied': return 'Вход отменён. Чтобы продолжить, подтвердите вход в Telegram.'
    case 'expired': return 'Время подтверждения истекло. Начните вход заново.'
    case 'unavailable': return 'Вход через Telegram временно недоступен. Попробуйте позже.'
    case 'invalid': return 'Не удалось подтвердить вход. Попробуйте ещё раз.'
  }
}

function loginURL(path: string) {
  const safe = /^\/(?!\/)/.test(path) && !/[\\\r\n#]/.test(path) && new TextEncoder().encode(path).length <= 2048
  return '/api/v1/auth/telegram?' + new URLSearchParams({ return_to: safe ? path : '/' })
}

export function WebSession({ children }: { children: ReactNode }) {
  const client = useQueryClient()
  const { pathname, search } = useLocation()
  const [signedOut, setSignedOut] = useState(false)
  useLayoutEffect(() => watchWebSession(() => setSignedOut(true)), [])
  useLayoutEffect(() => {
    if (signedOut) client.clear()
  }, [client, signedOut])

  const onLogin = pathname === '/login'
  if (!signedOut && !onLogin) return children
  const params = new URLSearchParams(search)
  const error = onLogin && loginError(params.get('error'))
  const returnTo = onLogin ? params.get('return_to') || '/' : pathname + search
  return (
    <main className="web-login">
      <img src={clubLogo} width={535} height={313} alt="Hikari" />
      <h1>Панель клуба</h1>
      {error && <p role="alert">{error}</p>}
      <a className="button primary" href={loginURL(returnTo)}>
        <Send size={19} aria-hidden="true" />
        Войти через Telegram
      </a>
    </main>
  )
}

export function WebMenu({ bot }: { bot?: string }) {
  const exit = useMutation({ mutationFn: logout })
  const username = bot?.replace(/^@/, '')
  return <>
    {username && /^\w+$/.test(username) && (
      <a className="nav-item" href={'https://t.me/' + username} target="_blank" rel="noopener noreferrer">
        <Bot size={20} strokeWidth={1.7} /> Открыть бота
      </a>
    )}
    <button className="nav-item web-logout" disabled={exit.isPending} onClick={() => exit.mutate()}>
      <LogOut size={20} strokeWidth={1.7} /> Выйти
    </button>
    {exit.isError && <p className="release-caption" role="alert">Не удалось выйти. Попробуйте ещё раз.</p>}
  </>
}
