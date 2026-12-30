export function isWeb() {
  return typeof document !== 'undefined' && !!document.querySelector('meta[name="hikari-mode"][content="web"]')
}

function csrfCookie() {
  return document.cookie.match(/(?:^|;\s*)__Host-hikari_csrf=([\w-]+)(?=;|$)/)?.[1]
}

// Keep the page tied to its original session. Another tab may sign into a different
// account while a form is open. Never submit the old form using the new CSRF token.
let session: { csrf?: string; end: () => void; channel?: BroadcastChannel } | undefined

export function watchWebSession(end: () => void) {
  const csrf = csrfCookie()
  let reloading = false
  const check = () => {
    const current = csrfCookie()
    if (current === csrf || reloading) return
    end()
    // Another tab completed login. Start with a clean page and query cache,
    // without carrying a form or replaying a request into the new session.
    if (current && location.pathname !== '/login') {
      reloading = true
      location.reload()
    }
  }
  const channel = window.BroadcastChannel && new BroadcastChannel('hikari-session')
  session = { csrf, end, channel }
  if (channel) {
    channel.onmessage = check
    channel.postMessage('check')
  }
  window.addEventListener('focus', check)
  window.addEventListener('pageshow', check)
  document.addEventListener('visibilitychange', check)
  const timer = window.setInterval(check, 60_000)
  return () => {
    session = undefined
    channel?.close()
    window.removeEventListener('focus', check)
    window.removeEventListener('pageshow', check)
    document.removeEventListener('visibilitychange', check)
    window.clearInterval(timer)
  }
}

export function endWebSession(logout = false) {
  if (logout) session?.channel?.postMessage('check')
  session?.end()
}

export function prepareWebRequest(headers: Headers, method = 'GET') {
  const csrf = csrfCookie()
  if (session && csrf !== session.csrf) return false
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase())) {
    if (!csrf) return false
    headers.set('X-Hikari-CSRF', csrf)
  }
  return true
}
