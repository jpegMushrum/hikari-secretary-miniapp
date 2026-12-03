import './card-transition.css'

let active: ViewTransition | undefined

export async function transitionCardPage(direction: 'forward' | 'back', update: () => Promise<void>) {
  const root = document.documentElement
  const workspace = document.querySelector<HTMLElement>('.workspace')
  if (!workspace || !document.startViewTransition ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    await update()
    return
  }

  active?.skipTransition()
  root.dataset.cardSlide = direction
  root.style.setProperty('--card-slide-inset', workspace.getBoundingClientRect().left + 'px')
  try {
    active = document.startViewTransition(update)
  } catch {
    active = undefined
    delete root.dataset.cardSlide
    root.style.removeProperty('--card-slide-inset')
    await update()
    return
  }

  const transition = active
  // Skipping a superseded transition rejects ready, but its DOM update still runs.
  void transition.ready.catch(() => {})
  try {
    await transition.finished
  } finally {
    if (active === transition) {
      active = undefined
      delete root.dataset.cardSlide
      root.style.removeProperty('--card-slide-inset')
    }
  }
}
