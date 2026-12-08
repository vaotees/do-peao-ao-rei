import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { hrefFor, navigate, parseHash, routeFromHash, useHashLocation, useHashRoute } from './router'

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

  it('falls back to home for unknown paths', () => {
    expect(routeFromHash('#/nada-aqui')).toBe('home')
    expect(routeFromHash('#/nada-aqui?contra=amigo')).toBe('home')
  })

  it('builds links', () => {
    expect(hrefFor('home')).toBe('#/')
    expect(hrefFor('play')).toBe('#/jogar')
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
