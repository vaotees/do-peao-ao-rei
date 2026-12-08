/** The game configuration lives in the URL: a reload keeps it, and the screen keeps it up to date. */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { installFakeEngines, type FakeEngines } from './engine/FakeEngine'
import type { BoardViewProps } from './ui/board/types'

// The real board has its own tests: a light stand-in keeps this one fast.
vi.mock('./ui/board/BoardView', () => ({
  BoardView: (props: BoardViewProps) => <div role="grid" aria-label={props.label} data-orientation={props.orientation} />,
}))

const chipNames = () => [...document.querySelectorAll('.player-chip-name')].map((el) => el.textContent)
const orientation = () => screen.getByRole('grid').dataset.orientation

let fakes: FakeEngines

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  fakes = installFakeEngines()
})

afterEach(() => {
  cleanup()
  fakes.restore()
  vi.useRealTimers()
  window.history.replaceState(null, '', '#')
})

describe('App', () => {
  it('starts the game the URL describes', async () => {
    window.history.replaceState(null, '', '#/jogar?contra=computador&nivel=afiado&cor=pretas')
    render(<App />)
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(chipNames()).toEqual(['Afiado', 'Você'])
    expect(orientation()).toBe('b')
    expect(fakes.latest('opponent')?.latestPending()?.options).toMatchObject({ skillLevel: 12 })
  })

  it('keeps a game with a friend without a query (stage 1 links)', () => {
    window.history.replaceState(null, '', '#/jogar')
    render(<App />)
    expect(chipNames()).toEqual(['Pretas', 'Brancas'])
    expect(fakes.created.opponent).toHaveLength(0)
  })

  it('writes a game started on the screen into the URL, replacing the entry', async () => {
    window.history.replaceState(null, '', '#/jogar?contra=amigo')
    const entries = window.history.length
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('button', { name: 'Nova partida' }))
    const dialog = screen.getByRole('dialog', { name: 'Nova partida' })
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Computador' }))
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Equilibrado' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Começar' }))
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(window.location.hash).toBe('#/jogar?contra=computador&nivel=equilibrado&cor=brancas')
    expect(window.history.length).toBe(entries)
    expect(chipNames()).toEqual(['Equilibrado', 'Você'])
    // The URL change coming back does not start yet another game.
    expect(fakes.latest('opponent')?.newGameCalls).toBe(1)
  })

  it('keeps the game when the wordmark opens "#/" (the home screen comes in stage 4)', async () => {
    window.history.replaceState(null, '', '#/jogar?contra=computador&nivel=afiado&cor=pretas')
    render(<App />)
    await act(() => vi.advanceTimersByTimeAsync(0))
    const engine = fakes.latest('opponent')!
    expect(engine.newGameCalls).toBe(1)
    expect(screen.getByRole('link', { name: /Xadrezverso/ }).getAttribute('href')).toBe('#/')
    act(() => {
      window.history.pushState(null, '', '#/')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(chipNames()).toEqual(['Afiado', 'Você'])
    expect(orientation()).toBe('b')
    expect(engine.newGameCalls).toBe(1)
  })

  it('opens a game between friends on "#/" when nothing was played before', () => {
    window.history.replaceState(null, '', '#/')
    render(<App />)
    expect(chipNames()).toEqual(['Pretas', 'Brancas'])
    expect(fakes.created.opponent).toHaveLength(0)
  })

  it('follows a URL changed by hand', async () => {
    window.history.replaceState(null, '', '#/jogar?contra=amigo')
    render(<App />)
    act(() => {
      window.history.replaceState(null, '', '#/jogar?contra=computador&nivel=calmo&cor=pretas')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(chipNames()).toEqual(['Calmo', 'Você'])
    expect(orientation()).toBe('b')
  })
})
