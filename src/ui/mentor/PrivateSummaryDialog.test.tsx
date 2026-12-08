import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PrivateSummary } from '../../mentor/types'
import { SAMPLE_SUMMARY } from './fixtures'
import { PrivateSummaryDialog } from './PrivateSummaryDialog'
import { visibleText } from './testing'

afterEach(cleanup)

const dialogText = () => visibleText(screen.getByRole('dialog'))

/** A seat with every help off ("Sem mentor"): nothing was judged, but the moves still teach. */
const NO_HELP: PrivateSummary = {
  goodMoves: 0,
  analysedMoves: 0,
  mistakesAvoided: 0,
  lesson: 'Você jogou 4 lances nesta partida. Cada partida ensina algo novo: na próxima, observe também os lances do adversário.',
  movesPlayed: 4,
  warningsUsed: false,
  warningsKept: 0,
  analysisUsed: false,
}

describe('PrivateSummaryDialog', () => {
  it('shows good moves, mistakes avoided and the lesson of the day, privately', () => {
    const onClose = vi.fn()
    render(<PrivateSummaryDialog open onClose={onClose} summary={SAMPLE_SUMMARY} />)
    const dialog = screen.getByRole('dialog', { name: 'Seu resumo da partida' })
    expect(dialog.textContent).toContain('Só você vê este resumo')
    expect(screen.getByText('Lances bons')).toBeTruthy()
    expect(screen.getByText('14 de 19 lances analisados.')).toBeTruthy()
    expect(screen.getByText('Erros evitados com o mentor')).toBeTruthy()
    expect(
      screen.getByText(
        'Você trocou 2 lances arriscados por outros depois dos avisos. Em 1 lance, você viu o aviso e jogou mesmo assim.',
      ),
    ).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Aprendizado do dia' }).textContent).toContain('pendurado')
    // Glossary terms in the lesson work as everywhere else.
    expect(screen.getByRole('button', { name: 'pendurado' })).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Fechar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('names the player in hot-seat games', () => {
    render(<PrivateSummaryDialog open onClose={vi.fn()} summary={SAMPLE_SUMMARY} playerName="Pretas" />)
    expect(screen.getByRole('dialog', { name: 'Pretas, este é o seu resumo' })).toBeTruthy()
  })

  it('never talks about warnings to a player whose warnings were off ("Mentor discreto")', () => {
    const discreet: PrivateSummary = { ...SAMPLE_SUMMARY, mistakesAvoided: 0, warningsUsed: false, warningsKept: 0 }
    render(<PrivateSummaryDialog open onClose={vi.fn()} summary={discreet} />)
    expect(dialogText()).toContain('14 de 19 lances analisados.')
    expect(dialogText()).not.toMatch(/aviso|Erros evitados/i)
    // Missing (older data): off, the private default.
    cleanup()
    const unknown: PrivateSummary = { ...discreet }
    delete unknown.warningsUsed
    render(<PrivateSummaryDialog open onClose={vi.fn()} summary={unknown} />)
    expect(dialogText()).not.toMatch(/aviso|Erros evitados/i)
  })

  it('with warnings on, says plainly that no move was changed, and how many warnings were played anyway', () => {
    const summary: PrivateSummary = { ...SAMPLE_SUMMARY, mistakesAvoided: 0, warningsKept: 0 }
    const { rerender } = render(<PrivateSummaryDialog open onClose={vi.fn()} summary={summary} />)
    expect(screen.getByText('Você não trocou nenhum lance depois de um aviso.')).toBeTruthy()
    rerender(<PrivateSummaryDialog open onClose={vi.fn()} summary={{ ...summary, warningsKept: 2 }} />)
    expect(
      screen.getByText('Você não trocou nenhum lance depois de um aviso. Em 2 lances, você viu o aviso e jogou mesmo assim.'),
    ).toBeTruthy()
    rerender(<PrivateSummaryDialog open onClose={vi.fn()} summary={{ ...summary, mistakesAvoided: 1 }} />)
    expect(screen.getByText('Você trocou 1 lance arriscado por outro depois de um aviso.')).toBeTruthy()
  })

  it('without counts, says why in true words and still gives the lesson of the day', () => {
    const { rerender } = render(<PrivateSummaryDialog open onClose={vi.fn()} summary={NO_HELP} />)
    expect(dialogText()).toContain(
      'Nesta partida, o motor não avaliou nenhum lance seu: as ajudas que usam o motor ficaram desligadas.',
    )
    expect(screen.getByRole('region', { name: 'Aprendizado do dia' }).textContent).toContain('Você jogou 4 lances')
    expect(dialogText()).not.toMatch(/Lances bons|lances analisados|aviso|Erros evitados|Na próxima, ele aparece/i)
    // The mentor analysed the turns, but no played move got a verdict (e.g. a broken engine).
    rerender(<PrivateSummaryDialog open onClose={vi.fn()} summary={{ ...NO_HELP, analysisUsed: true }} />)
    expect(dialogText()).toContain('Nesta partida, o motor não avaliou nenhum lance seu.')
    expect(dialogText()).not.toContain('desligadas')
    expect(screen.getByRole('region', { name: 'Aprendizado do dia' })).toBeTruthy()
    // Warnings on: their card stays, even with no counts.
    rerender(
      <PrivateSummaryDialog open onClose={vi.fn()} summary={{ ...NO_HELP, analysisUsed: true, warningsUsed: true, mistakesAvoided: 1 }} />,
    )
    expect(screen.getByText('Erros evitados com o mentor')).toBeTruthy()
    expect(screen.queryByText('Lances bons')).toBeNull()
    // No move at all: no lesson to tell.
    rerender(<PrivateSummaryDialog open onClose={vi.fn()} summary={{ ...NO_HELP, movesPlayed: 0 }} />)
    expect(screen.queryByRole('region', { name: 'Aprendizado do dia' })).toBeNull()
  })

  it('says "Preparando seu resumo…" while it is put together, and keeps "Fechar" usable', () => {
    const onClose = vi.fn()
    const { rerender } = render(<PrivateSummaryDialog open onClose={onClose} summary={null} loading />)
    expect(screen.getByRole('status').textContent).toBe('Preparando seu resumo…')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Fechar' }))
    rerender(<PrivateSummaryDialog open onClose={onClose} summary={SAMPLE_SUMMARY} />)
    expect(screen.queryByText('Preparando seu resumo…')).toBeNull()
    expect(screen.getByText('14 de 19 lances analisados.')).toBeTruthy()
  })

  it('says so when the summary could not be put together', () => {
    render(<PrivateSummaryDialog open onClose={vi.fn()} summary={null} />)
    expect(dialogText()).toContain('Não foi possível montar o seu resumo desta vez.')
  })
})
