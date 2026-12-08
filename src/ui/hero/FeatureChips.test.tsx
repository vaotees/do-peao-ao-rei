import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FEATURE_DESCRIPTION } from '../mentor/mentorText'
import { FeatureChips } from './FeatureChips'

/** The radar rings only the pieces you can win (src/coach/radar.ts), not every capture. */
const RADAR = 'Anéis mostram suas peças em perigo e as peças que você pode ganhar.'

/** jsdom has no scrollIntoView: a spy stands in for it. */
const scrollIntoView = vi.fn()

beforeEach(() => {
  Element.prototype.scrollIntoView = scrollIntoView
})

afterEach(() => {
  cleanup()
  scrollIntoView.mockReset()
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  Reflect.deleteProperty(window, 'matchMedia')
})

function mockReducedMotion(reduce: boolean) {
  window.matchMedia = vi.fn((query: string) => ({
    matches: reduce && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia
}

const chip = (name: string) => screen.getByRole('button', { name })
const tipOf = (button: HTMLElement) => document.getElementById(button.getAttribute('aria-describedby') ?? '')!
const openTips = () =>
  [...document.querySelectorAll<HTMLElement>('[role="tooltip"]')].filter((tip) => !tip.hidden).map((tip) => tip.textContent)

/** A finger tap, in the order a touch browser sends it: press, release, focus, click. */
function tap(element: HTMLElement) {
  fireEvent.pointerDown(element, { pointerType: 'touch' })
  fireEvent.pointerUp(element, { pointerType: 'touch' })
  act(() => element.focus())
  fireEvent.click(element, { detail: 1 })
}

describe('FeatureChips', () => {
  it('shows Semáforo, Radar and Mentor, each described by its one-line explanation', () => {
    render(<FeatureChips />)
    const list = screen.getByRole('list', { name: 'Ajuda opcional' })
    expect(within(list).getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Semáforo',
      'Radar',
      'Mentor',
    ])
    expect(tipOf(chip('Semáforo')).textContent).toBe(
      'As casas acendem em verde, laranja ou vermelho antes de você jogar.',
    )
    expect(tipOf(chip('Radar')).textContent).toBe(RADAR)
    expect(tipOf(chip('Mentor')).textContent).toBe('Avisa antes do erro e explica cada lance em português simples.')
    for (const tip of document.querySelectorAll('[role="tooltip"]')) expect((tip as HTMLElement).hidden).toBe(true)
  })

  it('opens on keyboard focus and closes with Esc or when focus leaves', () => {
    render(<FeatureChips />)
    act(() => chip('Radar').focus())
    expect(openTips()).toEqual([RADAR])
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(openTips()).toEqual([])

    act(() => chip('Mentor').focus())
    expect(openTips()).toEqual(['Avisa antes do erro e explica cada lance em português simples.'])
    act(() => chip('Mentor').blur())
    expect(openTips()).toEqual([])
  })

  it('opens on mouse hover, stays open on click, and closes when the mouse leaves', () => {
    const { container } = render(<FeatureChips />)
    fireEvent.pointerEnter(chip('Semáforo'), { pointerType: 'mouse' })
    expect(openTips()).toHaveLength(1)
    fireEvent.pointerDown(chip('Semáforo'), { pointerType: 'mouse' })
    act(() => chip('Semáforo').focus())
    fireEvent.pointerUp(chip('Semáforo'), { pointerType: 'mouse' })
    fireEvent.click(chip('Semáforo'), { detail: 1 })
    expect(openTips()).toEqual(['As casas acendem em verde, laranja ou vermelho antes de você jogar.'])
    fireEvent.pointerLeave(container.firstElementChild!, { pointerType: 'mouse' })
    expect(openTips()).toEqual([])
  })

  it('toggles on tap: one tap opens, a second tap closes, a tap elsewhere closes', () => {
    render(<FeatureChips />)
    tap(chip('Mentor'))
    expect(openTips()).toEqual(['Avisa antes do erro e explica cada lance em português simples.'])
    tap(chip('Mentor'))
    expect(openTips()).toEqual([])

    tap(chip('Semáforo'))
    tap(chip('Radar'))
    expect(openTips()).toEqual([RADAR])
    fireEvent.pointerDown(document.body, { pointerType: 'touch' })
    expect(openTips()).toEqual([])
  })

  it('promises on the Radar chip only what the radar marks, in the words of its switch', () => {
    render(<FeatureChips />)
    // A gold ring marks a piece you can win, not every piece you can take (1.e4 d5: exd5 gets none).
    expect(tipOf(chip('Radar')).textContent).toBe(FEATURE_DESCRIPTION.radar)
    expect(tipOf(chip('Radar')).textContent).not.toMatch(/capturar\.$/)
  })
})

describe('FeatureChips on short screens', () => {
  const smooth = { block: 'nearest', behavior: 'smooth' }

  it('a tap brings the explanation into view when it opens below the visible part of the screen', () => {
    render(<FeatureChips />)
    tap(chip('Radar'))
    expect(openTips()).toEqual([RADAR])
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
    expect(scrollIntoView.mock.contexts[0]).toBe(tipOf(chip('Radar')))
    expect(scrollIntoView).toHaveBeenCalledWith(smooth)

    // The second tap closes it: nothing to show.
    tap(chip('Radar'))
    expect(openTips()).toEqual([])
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
  })

  it('so does the keyboard, without moving under prefers-reduced-motion', () => {
    mockReducedMotion(true)
    render(<FeatureChips />)
    act(() => chip('Mentor').focus())
    expect(scrollIntoView.mock.contexts[0]).toBe(tipOf(chip('Mentor')))
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', behavior: 'auto' })
  })

  it('a mouse hover never scrolls the screen; a click on the chip does', () => {
    render(<FeatureChips />)
    fireEvent.pointerEnter(chip('Semáforo'), { pointerType: 'mouse' })
    expect(openTips()).toHaveLength(1)
    expect(scrollIntoView).not.toHaveBeenCalled()

    fireEvent.pointerDown(chip('Semáforo'), { pointerType: 'mouse' })
    act(() => chip('Semáforo').focus())
    fireEvent.pointerUp(chip('Semáforo'), { pointerType: 'mouse' })
    fireEvent.click(chip('Semáforo'), { detail: 1 })
    expect(openTips()).toHaveLength(1)
    expect(scrollIntoView.mock.contexts[0]).toBe(tipOf(chip('Semáforo')))
  })

  it('keeps the room the explanation took after it closes, so nothing jumps under the next tap', () => {
    const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get')
    const { container } = render(<FeatureChips />)
    const root = container.firstElementChild as HTMLElement
    expect(root.style.getPropertyValue('--chips-room')).toBe('')

    height.mockReturnValue(57)
    tap(chip('Mentor'))
    expect(root.style.getPropertyValue('--chips-room')).toBe('57px')
    fireEvent.pointerDown(document.body, { pointerType: 'touch' })
    expect(openTips()).toEqual([])
    expect(root.style.getPropertyValue('--chips-room')).toBe('57px')

    // It only grows: a shorter explanation keeps it, a taller one makes it grow.
    height.mockReturnValue(38)
    tap(chip('Radar'))
    expect(root.style.getPropertyValue('--chips-room')).toBe('57px')
    height.mockReturnValue(76)
    tap(chip('Semáforo'))
    expect(root.style.getPropertyValue('--chips-room')).toBe('76px')
  })
})
