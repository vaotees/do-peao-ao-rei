import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ROUTES,
  hrefFor,
  navigate,
  navigateBack,
  parseHash,
  routeFromHash,
  useHashLocation,
  useHashRoute,
  type RouteName,
} from './router'

afterEach(() => {
  cleanup()
  window.location.hash = ''
})

describe('routeFromHash', () => {
  it('maps the supported hashes', () => {
    expect(routeFromHash('')).toBe('home')
    expect(routeFromHash('#')).toBe('home')
    expect(routeFromHash('#/')).toBe('home')
    expect(routeFromHash('#/jogar')).toBe('play')
    expect(routeFromHash('#/jogar/')).toBe('play')
    expect(routeFromHash('#jogar')).toBe('play')
    expect(routeFromHash('#/Jogar?x=1')).toBe('play')
  })

  it('knows every screen', () => {
    expect(ROUTES).toEqual({ home: '/', setup: '/nova-partida', play: '/jogar', guide: '/pecas', about: '/sobre' })
    expect(routeFromHash('#/nova-partida')).toBe('setup')
    expect(routeFromHash('#/Nova-Partida/')).toBe('setup')
    expect(routeFromHash('#/pecas')).toBe('guide')
    expect(routeFromHash('#/pecas?x=1')).toBe('guide')
    expect(routeFromHash('#/sobre')).toBe('about')
    expect(routeFromHash('#sobre')).toBe('about')
    // Every route name round-trips through its own link.
    for (const name of Object.keys(ROUTES) as RouteName[]) expect(routeFromHash(hrefFor(name))).toBe(name)
  })

  it('falls back to home for unknown paths', () => {
    expect(routeFromHash('#/nada-aqui')).toBe('home')
    expect(routeFromHash('#/nada-aqui?contra=amigo')).toBe('home')
    // Close to a route is not a route.
    expect(routeFromHash('#/peças')).toBe('home')
    expect(routeFromHash('#/jogar/agora')).toBe('home')
    expect(routeFromHash('#/sobre-nos')).toBe('home')
  })

  it('builds links', () => {
    expect(hrefFor('home')).toBe('#/')
    expect(hrefFor('setup')).toBe('#/nova-partida')
    expect(hrefFor('play')).toBe('#/jogar')
    expect(hrefFor('guide')).toBe('#/pecas')
    expect(hrefFor('about')).toBe('#/sobre')
  })
})

describe('route query', () => {
  it('splits the route and its query', () => {
    expect(parseHash('#/jogar?contra=computador&nivel=calmo&cor=brancas')).toEqual({
      route: 'play',
      query: 'contra=computador&nivel=calmo&cor=brancas',
    })
    expect(parseHash('#/jogar/?contra=amigo')).toEqual({ route: 'play', query: 'contra=amigo' })
    expect(parseHash('#/jogar')).toEqual({ route: 'play', query: '' })
    expect(parseHash('#/jogar?')).toEqual({ route: 'play', query: '' })
    expect(parseHash('')).toEqual({ route: 'home', query: '' })
  })

  it('builds links with a query from a string, an object or URLSearchParams', () => {
    expect(hrefFor('play', 'contra=amigo')).toBe('#/jogar?contra=amigo')
    expect(hrefFor('play', '?contra=amigo')).toBe('#/jogar?contra=amigo')
    expect(hrefFor('play', { contra: 'computador', nivel: 'afiado' })).toBe('#/jogar?contra=computador&nivel=afiado')
    expect(hrefFor('play', new URLSearchParams('cor=pretas'))).toBe('#/jogar?cor=pretas')
    expect(hrefFor('play', '')).toBe('#/jogar')
  })

  it('navigates with a query, adding a history entry by default', () => {
    navigate('play', { contra: 'amigo' })
    expect(window.location.hash).toBe('#/jogar?contra=amigo')
  })

  it('can replace the current entry and still notifies the subscribers', () => {
    window.location.hash = '#/jogar?contra=amigo'
    const entries = window.history.length
    const onChange = vi.fn()
    window.addEventListener('hashchange', onChange)
    navigate('play', 'contra=computador&nivel=calmo&cor=brancas', { replace: true })
    window.removeEventListener('hashchange', onChange)
    expect(window.location.hash).toBe('#/jogar?contra=computador&nivel=calmo&cor=brancas')
    expect(window.history.length).toBe(entries)
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('does nothing when replacing with the same location', () => {
    window.history.replaceState(null, '', '#/jogar?contra=amigo')
    const onChange = vi.fn()
    window.addEventListener('hashchange', onChange)
    navigate('play', 'contra=amigo', { replace: true })
    window.removeEventListener('hashchange', onChange)
    expect(onChange).not.toHaveBeenCalled()
  })
})

describe('useHashRoute', () => {
  it('follows hash changes', () => {
    const { result } = renderHook(() => useHashRoute())
    expect(result.current).toBe('home')
    act(() => {
      navigate('play')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(result.current).toBe('play')
  })
})

describe('useHashLocation', () => {
  it('follows the route and its query, also on replace', () => {
    const { result } = renderHook(() => useHashLocation())
    expect(result.current).toEqual({ route: 'home', query: '' })
    act(() => navigate('play', 'contra=amigo', { replace: true }))
    expect(result.current).toEqual({ route: 'play', query: 'contra=amigo' })
    const first = result.current
    act(() => navigate('play', 'contra=computador&nivel=afiado&cor=pretas', { replace: true }))
    expect(result.current).toEqual({ route: 'play', query: 'contra=computador&nivel=afiado&cor=pretas' })
    expect(result.current).not.toBe(first)
  })

  it('keeps the same object while the hash does not change', () => {
    const { result, rerender } = renderHook(() => useHashLocation())
    const first = result.current
    rerender()
    expect(result.current).toBe(first)
  })
})

describe('history entries and navigateBack (an in-app "Voltar")', () => {
  it('marks each entry it adds with the route it comes from; a replaced entry keeps the mark', () => {
    window.history.replaceState(null, '', '#/')
    const entries = window.history.length
    navigate('setup')
    expect(window.history.length).toBe(entries + 1)
    expect(window.history.state).toEqual({ dprFrom: 'home' })
    // The setup's "Começar a partida": the screen before it is still the home screen.
    navigate('play', 'contra=amigo', { replace: true })
    expect(window.history.state).toEqual({ dprFrom: 'home' })
    // Navigating to where it already is adds nothing.
    navigate('play', 'contra=amigo')
    expect(window.history.length).toBe(entries + 1)
  })

  it('goes back when the app came from that screen: no new entry, and Back never reopens the screen left', async () => {
    window.history.replaceState(null, '', '#/')
    navigate('guide')
    const entries = window.history.length
    const back = vi.spyOn(window.history, 'back')
    navigateBack('home')
    // A second tap before the browser is back does not go back once more (out of the app).
    navigateBack('home')
    expect(back).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(window.location.hash).toBe('#/'))
    expect(window.history.length).toBe(entries)
    // The guide is ahead now, not behind.
    expect(window.history.state).toBeNull()
    // Back home, "Voltar" works again (there it has nothing to do).
    navigateBack('home')
    expect(back).toHaveBeenCalledTimes(1)
    expect(window.location.hash).toBe('#/')
  })

  it('leaves the screen anyway if the browser does not go back', () => {
    vi.useFakeTimers()
    try {
      window.history.replaceState(null, '', '#/')
      navigate('about')
      const entries = window.history.length
      const back = vi.spyOn(window.history, 'back').mockImplementation(() => {})
      navigateBack('home')
      expect(back).toHaveBeenCalledTimes(1)
      vi.advanceTimersByTime(1999)
      expect(window.location.hash).toBe('#/sobre')
      vi.advanceTimersByTime(1)
      expect(window.location.hash).toBe('#/')
      expect(window.history.length).toBe(entries)
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([
    ['a direct link', null],
    ['another screen (the guide)', 'guide'],
  ])('replaces the entry when the app did not come from that screen: %s', (_, before) => {
    window.history.replaceState(null, '', before ? '#/pecas' : '#/nova-partida')
    if (before) navigate('setup')
    const entries = window.history.length
    const back = vi.spyOn(window.history, 'back')
    const onChange = vi.fn()
    window.addEventListener('hashchange', onChange)
    navigateBack('home')
    window.removeEventListener('hashchange', onChange)
    expect(back).not.toHaveBeenCalled()
    expect(window.location.hash).toBe('#/')
    expect(window.history.length).toBe(entries)
    expect(onChange).toHaveBeenCalledTimes(1)
  })
})
