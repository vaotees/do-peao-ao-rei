import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { hrefFor, navigate, routeFromHash, useHashRoute } from './router'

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
  })

  it('builds links', () => {
    expect(hrefFor('home')).toBe('#/')
    expect(hrefFor('play')).toBe('#/jogar')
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
