/**
 * Tiny hash router: "#/" (home) and "#/jogar" (game), each with an optional query after "?"
 * ("#/jogar?contra=computador&nivel=calmo&cor=brancas"). Hash routes work on GitHub Pages without
 * server rewrites. Stage 4 adds the home, setup and "Como as peças andam" screens to ROUTES.
 */
import { useMemo, useSyncExternalStore } from 'react'

export const ROUTES = {
  home: '/',
  play: '/jogar',
} as const

export type RouteName = keyof typeof ROUTES

/** A route query: "a=1&b=2" (a leading "?" is fine), URLSearchParams or a plain object. */
export type RouteQuery = string | URLSearchParams | Readonly<Record<string, string>>

export interface HashLocation {
  route: RouteName
  /** Everything after "?" in the hash, without the "?" ("" when there is none). */
  query: string
}

export interface NavigateOptions {
  /**
   * Replace the current history entry instead of adding one (e.g. the game screen keeping its
   * configuration in the URL: the browser's Back button then leaves the game, as before).
   */
  replace?: boolean
}

const ROUTE_NAMES = Object.keys(ROUTES) as RouteName[]

function normalizePath(path: string): string {
  const clean = path.trim().toLowerCase()
  const withSlash = clean.startsWith('/') ? clean : `/${clean}`
  return withSlash.length > 1 ? withSlash.replace(/\/+$/, '') || '/' : '/'
}

/** Route and query of a location hash ("#/jogar?contra=amigo"); unknown paths fall back to 'home'. */
export function parseHash(hash: string): HashLocation {
  const raw = hash.replace(/^#/, '')
  const mark = raw.indexOf('?')
  const path = normalizePath(mark < 0 ? raw : raw.slice(0, mark))
  const query = mark < 0 ? '' : raw.slice(mark + 1)
  return { route: ROUTE_NAMES.find((name) => ROUTES[name] === path) ?? 'home', query }
}

/** Route for a location hash ("#/jogar" → 'play'); unknown paths fall back to 'home'. */
export function routeFromHash(hash: string): RouteName {
  return parseHash(hash).route
}

function queryText(query: RouteQuery | undefined): string {
  if (query === undefined) return ''
  if (typeof query === 'string') return query.replace(/^\?/, '')
  return new URLSearchParams(query as URLSearchParams | Record<string, string>).toString()
}

/** href for links: "#/jogar", "#/jogar?contra=amigo". */
export function hrefFor(route: RouteName, query?: RouteQuery): string {
  const text = queryText(query)
  return `#${ROUTES[route]}${text ? `?${text}` : ''}`
}

export function navigate(route: RouteName, query?: RouteQuery, options: NavigateOptions = {}): void {
  const href = hrefFor(route, query)
  if (!options.replace) {
    window.location.hash = href.slice(1)
    return
  }
  if (window.location.hash === href) return
  const oldURL = window.location.href
  window.history.replaceState(window.history.state, '', href)
  // replaceState fires no event: tell the subscribers (useHashLocation) ourselves.
  window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL, newURL: window.location.href }))
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

const readHash = () => window.location.hash
const serverHash = () => ''

/** Current route and query, following hash changes. */
export function useHashLocation(): HashLocation {
  const hash = useSyncExternalStore(subscribe, readHash, serverHash)
  return useMemo(() => parseHash(hash), [hash])
}

export function useHashRoute(): RouteName {
  return useHashLocation().route
}
