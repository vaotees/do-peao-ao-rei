import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PrivateSummary, Seat } from '../../mentor/types'
import { SAMPLE_SUMMARY } from '../mentor/fixtures'
import { mockMatchMedia, prefersReducedMotion } from '../mentor/testing'
import { SummaryFlow } from './SummaryFlow'

const SOLO: Seat = { id: 'solo', color: 'w' }
const WHITE: Seat = { id: 'local-w', color: 'w' }
const BLACK: Seat = { id: 'local-b', color: 'b' }

/** getSummary answering only when the test says so. */
function deferredSummary() {
  let answer: (summary: PrivateSummary) => void = () => {}
  const getSummary = vi.fn(
    (_seat: Seat) =>
      new Promise<PrivateSummary>((resolve) => {
        answer = resolve
      }),
  )
  return { getSummary, answer: (summary: PrivateSummary) => act(async () => answer(summary)) }
}

let restoreMedia = () => {}

beforeEach(() => {
  vi.useFakeTimers()
  restoreMedia = mockMatchMedia(prefersReducedMotion)
})

afterEach(() => {
  cleanup()
  restoreMedia()
  vi.useRealTimers()
})

describe('SummaryFlow', () => {
  it('says "Preparando seu resumo…" while the summary is put together, then shows it', async () => {
    const { getSummary, answer } = deferredSummary()
    render(<SummaryFlow open onClose={vi.fn()} seats={[SOLO]} getSummary={getSummary} />)
    const dialog = screen.getByRole('dialog', { name: 'Seu resumo da partida' })
    expect(within(dialog).getByRole('status').textContent).toBe('Preparando seu resumo…')
    expect(getSummary).toHaveBeenCalledWith(SOLO)
    await answer(SAMPLE_SUMMARY)
    expect(within(dialog).queryByText('Preparando seu resumo…')).toBeNull()
    expect(within(dialog).getByText('14 de 19 lances analisados.')).toBeTruthy()
  })

  it('between friends: the handover first, and the loading summary only after that player’s tap', async () => {
    const { getSummary, answer } = deferredSummary()
    render(<SummaryFlow open onClose={vi.fn()} seats={[WHITE, BLACK]} getSummary={getSummary} />)
    fireEvent.click(within(screen.getByRole('dialog', { name: 'De quem é o resumo?' })).getByRole('button', { name: 'Pretas' }))
    await act(async () => vi.advanceTimersByTimeAsync(500))
    // The handover: nothing is being put together yet.
    expect(getSummary).not.toHaveBeenCalled()
    expect(document.querySelector('.private-summary')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Resumo das Pretas' }))
    await act(async () => vi.advanceTimersByTimeAsync(400))
    // The tap lifts the cover at once: the player sees that their summary is coming.
    expect(screen.queryByRole('button', { name: 'Resumo das Pretas' })).toBeNull()
    const dialog = screen.getByRole('dialog', { name: 'Pretas, este é o seu resumo' })
    expect(within(dialog).getByRole('status').textContent).toBe('Preparando seu resumo…')
    expect(getSummary).toHaveBeenCalledWith(BLACK)
    await answer({ ...SAMPLE_SUMMARY, goodMoves: 3, analysedMoves: 4 })
    expect(within(dialog).getByText('3 de 4 lances analisados.')).toBeTruthy()
  })

  it('"Fechar" works while it is still being put together', async () => {
    const { getSummary, answer } = deferredSummary()
    const onClose = vi.fn()
    const { rerender } = render(<SummaryFlow open onClose={onClose} seats={[SOLO]} getSummary={getSummary} />)
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    rerender(<SummaryFlow open={false} onClose={onClose} seats={[SOLO]} getSummary={getSummary} />)
    await answer(SAMPLE_SUMMARY)
    await act(async () => vi.advanceTimersByTimeAsync(1000))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
