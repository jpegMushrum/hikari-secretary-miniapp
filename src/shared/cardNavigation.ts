import { useLayoutEffect, useRef, type MouseEvent } from 'react'
import { UNSAFE_createBrowserHistory as createBrowserHistory, useLocation, useNavigate } from 'react-router-dom'
import { transitionCardPage } from './cardTransition'

type ListPosition = { key: string; top: number; left: number; disclosure?: string }
let lastList: ListPosition | undefined
let arrival: { url: string; direction: 'forward' | 'back'; finish: () => void } | undefined

const page = () => document.scrollingElement ?? document.documentElement
const table = () => document.querySelector<HTMLElement>('.table-scroll')

function ordinaryClick(event: MouseEvent<HTMLAnchorElement>) {
  return !event.defaultPrevented && event.button === 0 &&
    !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey
}

function slide(direction: 'forward' | 'back', url: string, navigate: () => void, isCurrent?: () => boolean) {
  return transitionCardPage(direction, () => new Promise<void>(resolve => {
    if (isCurrent && !isCurrent()) return resolve()
    arrival?.finish()
    // Release the snapshot even if routing is interrupted before the destination mounts.
    const timer = window.setTimeout(finish, 3500)
    function finish() {
      window.clearTimeout(timer)
      if (arrival?.finish === finish) arrival = undefined
      resolve()
    }
    arrival = { url, direction, finish }
    navigate()
  }))
}

// On POP the browser has already changed the URL. Delay only the router's render
// so the old card can be captured without replaying or rewriting browser history.
export function createCardHistory() {
  const history = createBrowserHistory({ v5Compat: true })
  const push = history.push
  history.push = (to, state, ...options) => {
    // The browser consults the destination entry's mode on a future Back.
    // Mark the list before leaving it; popstate is too late to prevent the
    // browser from scrolling the still-visible card to the list's position.
    window.history.scrollRestoration = state?.cardOrigin ? 'manual' : 'auto'
    push(to, state, ...options)
    window.history.scrollRestoration = 'auto'
  }
  const listen = history.listen
  history.listen = notify => {
    let previous = history.location
    let sequence = 0
    const unsubscribe = listen(update => {
      const source = previous
      previous = update.location
      const current = ++sequence
      const origin: ListPosition | undefined = source.state?.cardOrigin
      const from = source.state?.from
      if (update.action === 'POP' && update.delta === -1 && origin && typeof from === 'string' &&
          (origin.key === update.location.key || from.split(/[?#]/)[0] === update.location.pathname) &&
          arrival?.direction !== 'back') {
        lastList = origin
        void slide('back', from, () => notify(update), () => sequence === current)
      } else {
        notify(update)
      }
    })
    return () => { sequence++; unsubscribe() }
  }
  return history
}

export function useCardNavigation(ready: boolean) {
  const location = useLocation()
  const navigate = useNavigate()
  const leaving = useRef(false)
  const url = location.pathname + location.search + location.hash
  useLayoutEffect(() => {
    // A user may have edited the previous entry's filters before using browser Forward.
    if (arrival?.direction === 'back' && arrival.url !== url &&
        arrival.url.split(/[?#]/)[0] === location.pathname) {
      void navigate(arrival.url, { replace: true, state: location.state })
      return
    }
    const destination = arrival?.url === url ? arrival : undefined
    if (destination) page().scrollTop = 0
    if (!ready) {
      // Start this deadline only once the destination's loading screen has committed.
      if (!destination) return
      const timer = window.setTimeout(destination.finish, 350)
      return () => window.clearTimeout(timer)
    }
    if (lastList && (lastList.key === location.key || destination?.direction === 'back')) {
      const disclosure = lastList.disclosure && document.getElementById(lastList.disclosure)
      if (disclosure instanceof HTMLDetailsElement) disclosure.open = true
      page().scrollTop = lastList.top
      const scroller = table()
      if (scroller) scroller.scrollLeft = lastList.left
      lastList = undefined
    }
    destination?.finish()
  }, [ready, location.key, location.pathname, location.state, navigate, url])

  function openCard(event: MouseEvent<HTMLAnchorElement>) {
    if (!ordinaryClick(event)) return
    event.preventDefault()
    if (leaving.current) return
    leaving.current = true
    const { pathname, search, hash } = event.currentTarget
    const target = pathname + search + hash
    const position = {
      key: location.key, top: page().scrollTop, left: table()?.scrollLeft ?? 0,
      disclosure: event.currentTarget.closest('details[open][id]')?.id,
    }
    lastList = position
    void slide('forward', target, () => navigate(target, { state: { from: url, cardOrigin: position } }))
      .finally(() => { leaving.current = false })
  }

  function returnToList(event: MouseEvent<HTMLAnchorElement>) {
    const position = location.state?.cardOrigin as ListPosition | undefined
    if (!ordinaryClick(event)) return
    event.preventDefault()
    if (leaving.current) return
    leaving.current = true
    lastList = position
    const { pathname, search, hash } = event.currentTarget
    const target = pathname + search + hash
    void slide('back', target, () => position ? navigate(-1) : navigate(target, { replace: true }))
      .finally(() => { leaving.current = false })
  }
  return { openCard, returnToList }
}
