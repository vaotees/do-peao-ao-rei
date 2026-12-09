/**
 * What changes around a screen when the route changes: the document title (the browser tab,
 * history, screen readers) and the keyboard focus, so keyboard and screen reader users land at
 * the start of the new screen instead of on a button that no longer exists.
 */
import { useEffect, useLayoutEffect, useRef } from 'react'
import type { RouteName } from './router'

/** Titles never carry anything private (no mentor help, no settings). */
export const ROUTE_TITLES: Record<RouteName, string> = {
  home: 'Do Peão ao Rei — Aprenda xadrez jogando',
  setup: 'Nova partida — Do Peão ao Rei',
  play: 'Partida — Do Peão ao Rei',
  guide: 'Como as peças andam — Do Peão ao Rei',
  about: 'Sobre — Do Peão ao Rei',
}

/** Keeps document.title in step with the route (the first load included). */
export function useRouteTitle(route: RouteName): void {
  useEffect(() => {
    document.title = ROUTE_TITLES[route]
  }, [route])
}

/**
 * Calls `focusScreen` after every route change, once the new screen is in the page. Not on the
 * first load: the browser's own starting point is kept then.
 */
export function useRouteFocus(route: RouteName, focusScreen: (route: RouteName) => void): void {
  const shown = useRef(route)
  const focusRef = useRef(focusScreen)
  useLayoutEffect(() => {
    focusRef.current = focusScreen
  })
  useEffect(() => {
    if (shown.current === route) return
    shown.current = route
    focusRef.current(route)
  }, [route])
}

/**
 * Focuses the h1 of the screen showing in `main` (its only child without `hidden`), without
 * scrolling. Each screen gives its h1 tabIndex -1, so it can take the focus without joining the
 * Tab order.
 */
export function focusScreenHeading(main: HTMLElement | null): void {
  const heading = main?.querySelector<HTMLElement>(':scope > :not([hidden]) h1')
  if (!heading) return
  if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1
  heading.focus({ preventScroll: true })
}
