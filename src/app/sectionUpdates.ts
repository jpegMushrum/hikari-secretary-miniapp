import { useEffect, useSyncExternalStore } from 'react'

// Keep a visit for this session when persistent storage is unavailable.
const sessionVisits = new Set<string>()
const updatesChanged = 'hikari:section-update-seen'

function subscribe(notify: () => void) {
  window.addEventListener(updatesChanged, notify)
  window.addEventListener('storage', notify)
  return () => {
    window.removeEventListener(updatesChanged, notify)
    window.removeEventListener('storage', notify)
  }
}

function hasVisited(key: string) {
  if (sessionVisits.has(key)) return true
  try { return localStorage.getItem(key) === '1' } catch { return false }
}

type Panel = { id: string; updateVersion?: string }

function visitKey(user: number, panel: Panel) {
  return `hikari.panelVisit.${user}.${panel.id}.${panel.updateVersion}`
}

export function useSectionUpdates(user: number | undefined, panels: Panel[]) {
  // Module IDs are route slugs. A string gives the store a stable snapshot
  // when unrelated tabs write to localStorage.
  const getUnread = () => user === undefined ? '' : panels.filter(panel =>
    panel.updateVersion && !hasVisited(visitKey(user, panel))).map(panel => panel.id).join(' ')
  const unread = useSyncExternalStore(subscribe, getUnread)
  return unread ? unread.split(' ') : []
}

// Mount inside the same Suspense boundary as the route so lazy imports have
// committed before an update is acknowledged, including on direct links.
export function SectionUpdateVisit({ user, panel }: { user: number; panel: Panel }) {
  const key = visitKey(user, panel)
  useEffect(() => {
    if (hasVisited(key)) return
    try { localStorage.setItem(key, '1') } catch { sessionVisits.add(key) }
    window.dispatchEvent(new Event(updatesChanged))
  }, [key])
  return null
}
