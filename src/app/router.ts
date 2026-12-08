/**
 * Tiny hash router: "#/" (home) and "#/jogar" (game). Hash routes work on GitHub Pages without
 * server rewrites. Stage 4 adds the home, setup and "Como as peças andam" screens to ROUTES.
 */
import { useSyncExternalStore } from 'react'

export const ROUTES = {
  home: '/',
  play: '/jogar',
} as const

export type RouteName = keyof typeof ROUTES

const ROUTE_NAMES = Object.keys(ROUTES) as RouteName[]

function normalizePath(path: string): string {
  const clean = (path.split('?')[0] ?? '').trim().toLowerCase()
  const withSlash = clean.startsWith('/') ? clean : `/${clean}`
  return withSlash.length > 1 ? withSlash.replace(/\/+$/, '') || '/' : '/'
}

/** Route for a location hash ("#/jogar" → 'play'); unknown paths fall back to 'home'. */
export function routeFromHash(hash: string): RouteName {
  const path = normalizePath(hash.replace(/^#/, ''))
  return ROUTE_NAMES.find((name) => ROUTES[name] === path) ?? 'home'
}

/** href for links: "#/jogar". */
export function hrefFor(route: RouteName): string {
  return `#${ROUTES[route]}`
}

export function navigate(route: RouteName): void {
  window.location.hash = ROUTES[route]
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

export function useHashRoute(): RouteName {
  return useSyncExternalStore(
    subscribe,
    () => routeFromHash(window.location.hash),
    () => 'home',
  )
}
