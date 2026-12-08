/**
 * Tiny hash router. Hash routes work on GitHub Pages without server rewrites:
 *   "#/"             home ("Jogue xadrez do seu jeito.")
 *   "#/nova-partida" game setup ("Contra quem?", then "Seu mentor")
 *   "#/jogar"        the game, configured by its query ("#/jogar?contra=computador&nivel=calmo&cor=brancas")
 *   "#/pecas"        "Como as peças andam"
 *   "#/sobre"        "Sobre"
 * Every route may carry a query after "?". Unknown paths (and an empty hash) are the home screen.
 * Each history entry the app adds remembers the route it was added from, so an in-app "Voltar"
 * can be a real step back (navigateBack).
 */
import { useMemo, useSyncExternalStore } from 'react'

export const ROUTES = {
  home: '/',
  setup: '/nova-partida',
  play: '/jogar',
  guide: '/pecas',
  about: '/sobre',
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

/** In the state of every history entry the app adds: the route it was added from. */
const FROM_KEY = 'xvFrom'

/** The route the app added the current history entry from (null: a direct link, a typed address, a plain link). */
function routeBefore(): RouteName | null {
  const state: unknown = window.history.state
  const from = state !== null && typeof state === 'object' ? (state as Record<string, unknown>)[FROM_KEY] : null
  return typeof from === 'string' && Object.hasOwn(ROUTES, from) ? (from as RouteName) : null
}

export function navigate(route: RouteName, query?: RouteQuery, options: NavigateOptions = {}): void {
  const href = hrefFor(route, query)
  if (window.location.hash === href) return
  const oldURL = window.location.href
  if (options.replace) {
    // The entry before this one stays the same: so does what this entry remembers of it.
    window.history.replaceState(window.history.state, '', href)
  } else {
    window.history.pushState({ [FROM_KEY]: parseHash(window.location.hash).route }, '', href)
  }
  // pushState and replaceState fire no event: tell the subscribers (useHashLocation) ourselves.
  window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL, newURL: window.location.href }))
}

let goingBack = false

/**
 * An in-app "Voltar" to `route`. When the app added the current entry from that route (the
 * entry before it is that screen), it goes back to it, so the browser's Back does not open the
 * screen just left again. Otherwise (a direct link, a reload of an older entry, another way in)
 * the current entry is replaced: Back never comes back to the screen left either.
 */
export function navigateBack(route: RouteName): void {
  // A second tap before the browser is back would go back once more, out of the app.
  if (goingBack) return
  if (routeBefore() !== route) {
    navigate(route, undefined, { replace: true })
    return
  }
  goingBack = true
  const from = window.location.href
  const done = () => {
    goingBack = false
    window.clearTimeout(timer)
    window.removeEventListener('hashchange', done)
  }
  window.addEventListener('hashchange', done)
  // Should the browser not go back at all, this screen is left anyway.
  const timer = window.setTimeout(() => {
    done()
    if (window.location.href === from) navigate(route, undefined, { replace: true })
  }, 2000)
  window.history.back()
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
