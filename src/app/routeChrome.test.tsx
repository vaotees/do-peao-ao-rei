import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ROUTE_TITLES, focusScreenHeading, useRouteFocus, useRouteTitle } from './routeChrome'
import type { RouteName } from './router'

afterEach(() => {
  cleanup()
  document.title = ''
})

function Chrome({ route, onFocus }: { route: RouteName; onFocus: (route: RouteName) => void }) {
  useRouteTitle(route)
  useRouteFocus(route, onFocus)
  return null
}

describe('route chrome', () => {
  it('gives every screen its title, the first load included', () => {
    const onFocus = vi.fn()
    const { rerender } = render(<Chrome route="home" onFocus={onFocus} />)
    expect(document.title).toBe('Xadrezverso — Jogue xadrez do seu jeito')
    for (const route of ['setup', 'play', 'guide', 'about'] as const) {
      rerender(<Chrome route={route} onFocus={onFocus} />)
      expect(document.title).toBe(ROUTE_TITLES[route])
    }
    expect(Object.values(ROUTE_TITLES)).toEqual([
      'Xadrezverso — Jogue xadrez do seu jeito',
      'Nova partida — Xadrezverso',
      'Partida — Xadrezverso',
      'Como as peças andam — Xadrezverso',
      'Sobre — Xadrezverso',
    ])
  })

  it('moves the focus on each route change, not on the first load', () => {
    const onFocus = vi.fn()
    const { rerender } = render(<Chrome route="play" onFocus={onFocus} />)
    expect(onFocus).not.toHaveBeenCalled()
    rerender(<Chrome route="play" onFocus={onFocus} />)
    expect(onFocus).not.toHaveBeenCalled()
    rerender(<Chrome route="home" onFocus={onFocus} />)
    expect(onFocus).toHaveBeenLastCalledWith('home')
    rerender(<Chrome route="play" onFocus={onFocus} />)
    expect(onFocus).toHaveBeenLastCalledWith('play')
    expect(onFocus).toHaveBeenCalledTimes(2)
  })

  it('focuses the h1 of the screen showing, never one of a hidden screen', () => {
    const { container } = render(
      <main>
        <div hidden>
          <h1>Partida</h1>
        </div>
        <div>
          <h1>Sobre o Xadrezverso</h1>
        </div>
      </main>,
    )
    const main = container.querySelector('main')!
    focusScreenHeading(main)
    const focused = document.activeElement as HTMLElement
    expect(focused.textContent).toBe('Sobre o Xadrezverso')
    // A heading without tabindex gets -1: it takes the focus without joining the Tab order.
    expect(focused.tabIndex).toBe(-1)
    expect(() => focusScreenHeading(null)).not.toThrow()
  })
})
