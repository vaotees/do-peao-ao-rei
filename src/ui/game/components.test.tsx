import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ChessGame } from '../../game/chessGame'
import type { MoveRecord } from '../../game/types'
import { GameOverDialog } from './GameOverDialog'
import { MoveHistory } from './MoveHistory'
import { PlayerChip } from './PlayerChip'
import { PromotionPicker } from './PromotionPicker'

afterEach(cleanup)

function historyOf(...moves: string[]): readonly MoveRecord[] {
  const game = new ChessGame()
  for (const move of moves) if (!game.moveFromNotation(move)) throw new Error(`illegal ${move}`)
  return game.history()
}

describe('MoveHistory', () => {
  it('lists the moves in Portuguese notation, numbered, latest highlighted', () => {
    render(<MoveHistory history={historyOf('e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'O-O', 'Nf6', 'Qe2')} />)
    const rows = screen.getAllByRole('row').slice(1) // skip the header row
    expect(rows.map((row) => row.textContent)).toEqual(['1.e4e5', '2.Cf3Cc6', '3.Bb5a6', '4.O-OCf6', '5.De2'])
    const latest = screen.getByRole('cell', { name: 'De2' })
    expect(latest.getAttribute('aria-current')).toBe('true')
    expect(document.querySelectorAll('[aria-current]')).toHaveLength(1)
  })

  it('shows only the moves: no marks, symbols or extra text in the cells', () => {
    const history = historyOf('e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qa5')
    render(<MoveHistory history={history} />)
    const cells = screen.getAllByRole('cell').map((cell) => cell.textContent)
    expect(cells).toEqual(['e4', 'd5', 'exd5', 'Dxd5', 'Cc3', 'Da5'])
  })

  it('collapses and expands from its "Lances" button, with the count', () => {
    render(<MoveHistory history={historyOf('e4', 'e5', 'Nf3')} defaultExpanded={false} />)
    const toggle = screen.getByRole('button', { name: 'Lances 3' })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    const body = document.getElementById(toggle.getAttribute('aria-controls')!)!
    expect(body.hidden).toBe(true)
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(body.hidden).toBe(false)
  })

  it('lets the keyboard reach the list to scroll it: a focusable region with its own name', () => {
    render(<MoveHistory history={historyOf('e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6')} />)
    // Safari never focuses a scroll box by itself: without this, older moves are out of reach.
    const list = screen.getByRole('region', { name: 'Histórico de lances' })
    expect(list.classList.contains('history-scroll')).toBe(true)
    expect(list.tabIndex).toBe(0)
    list.focus()
    expect(document.activeElement).toBe(list)
    // The table inside keeps its caption, and the region's name does not repeat it.
    const table = within(list).getByRole('table', { name: 'Lances da partida' })
    expect(table.querySelector('caption')?.textContent).not.toBe(list.getAttribute('aria-label'))
    // Nothing to scroll before the first move: no list, no region.
    cleanup()
    render(<MoveHistory history={[]} sideToMove="w" />)
    expect(screen.queryByRole('region')).toBeNull()
  })

  it('keeps the latest move in view when the list box resizes, unless the player scrolled up', () => {
    const observers: Array<() => void> = []
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          observers.push(callback)
        }
        observe() {}
        disconnect() {}
      },
    )
    try {
      render(<MoveHistory history={historyOf('e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6')} />)
      const box = document.querySelector<HTMLElement>('.history-scroll')!
      Object.defineProperty(box, 'scrollHeight', { configurable: true, value: 300 })
      Object.defineProperty(box, 'clientHeight', { configurable: true, value: 100 })
      expect(observers).toHaveLength(1)

      // At the end (nothing scrolled by hand): a smaller box still shows the latest move.
      box.scrollTop = 0
      observers[0]()
      expect(box.scrollTop).toBe(300)

      // The player scrolled up to read older moves: a resize leaves the list where it is.
      box.scrollTop = 40
      fireEvent.scroll(box)
      observers[0]()
      expect(box.scrollTop).toBe(40)

      // Back at the end: followed again.
      box.scrollTop = 200
      fireEvent.scroll(box)
      box.scrollTop = 150
      observers[0]()
      expect(box.scrollTop).toBe(300)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('folds the notation key behind a button when asked (short windows)', () => {
    const { rerender } = render(<MoveHistory history={historyOf('e4', 'e5', 'Qh5')} foldLegend />)
    expect(screen.queryByRole('list', { name: 'Letras das peças' })).toBeNull()
    const key = screen.getByRole('button', { name: 'Letras das peças' })
    expect(key.getAttribute('aria-expanded')).toBe('false')
    const legend = document.getElementById(key.getAttribute('aria-controls')!)!
    expect(legend.hidden).toBe(true)
    fireEvent.click(key)
    expect(key.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('list', { name: 'Letras das peças' })).toBe(legend)
    // The moves stay as they are: only the key folds.
    expect(screen.getByRole('cell', { name: 'Dh5' })).toBeTruthy()
    fireEvent.click(key)
    expect(legend.hidden).toBe(true)

    // Without foldLegend, the key is always there and there is no button.
    rerender(<MoveHistory history={historyOf('e4', 'e5', 'Qh5')} />)
    expect(screen.queryByRole('button', { name: 'Letras das peças' })).toBeNull()
    expect(screen.getByRole('list', { name: 'Letras das peças' }).hidden).toBe(false)
  })

  it('has a friendly empty state that says who starts', () => {
    const { rerender } = render(<MoveHistory history={[]} sideToMove="w" />)
    expect(screen.getByText('Nenhum lance ainda. As Brancas começam.')).toBeTruthy()
    // A position with Black to move (a puzzle, a resumed game).
    rerender(<MoveHistory history={[]} sideToMove="b" />)
    expect(screen.getByText('Nenhum lance ainda. As Pretas começam.')).toBeTruthy()
    rerender(<MoveHistory history={[]} />)
    expect(screen.getByText('Nenhum lance ainda.')).toBeTruthy()
  })
})

describe('PlayerChip', () => {
  it('announces the turn, captured pieces and the advantage', () => {
    render(<PlayerChip color="w" name="Brancas" isTurn captured={['n', 'p', 'p']} advantage={2} />)
    const chip = screen.getByRole('group', { name: 'Brancas' })
    expect(chip.textContent).toContain('vez de jogar')
    expect(chip.textContent).toContain('Peças capturadas: 1 Cavalo e 2 Peões. Vantagem de 2 pontos.')
    expect(chip.querySelectorAll('.player-chip-piece')).toHaveLength(3)
    expect(chip.querySelector('.player-chip-advantage')?.textContent).toBe('+2')
  })

  it('shows "Xeque!" when in check and hides a non-positive advantage', () => {
    render(<PlayerChip color="b" name="Pretas" isTurn inCheck captured={[]} advantage={-3} />)
    const chip = screen.getByRole('group', { name: 'Pretas' })
    expect(within(chip).getByText('Xeque!')).toBeTruthy()
    expect(chip.querySelector('.player-chip-advantage')).toBeNull()
  })

  it('shows the result at the end, in words that fit every name (a plural color too)', () => {
    const { rerender } = render(
      <PlayerChip color="b" name="Pretas" isTurn={false} captured={[]} advantage={0} outcome="won" />,
    )
    const chip = screen.getByRole('group', { name: 'Pretas' })
    // "Pretas Vitória!", never "Pretas Venceu!" (a verb in the singular after a plural name).
    expect(chip.querySelector('.player-chip-badge')?.textContent).toBe('Vitória!')
    expect(chip.textContent).not.toContain('Venceu')

    rerender(<PlayerChip color="b" name="Pretas" isTurn={false} captured={[]} advantage={0} outcome="draw" />)
    expect(chip.querySelector('.player-chip-badge')?.textContent).toBe('Empate')

    // A loss gets no badge, even with the King in check (the mated side).
    rerender(<PlayerChip color="b" name="Pretas" isTurn={false} inCheck captured={[]} advantage={0} outcome="lost" />)
    expect(chip.querySelector('.player-chip-badge')).toBeNull()
  })

  it('groups equal pieces even when they are not next to each other', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { container } = render(<PlayerChip color="w" name="Brancas" isTurn={false} captured={['b', 'n', 'b']} advantage={0} />)
    const groups = [...container.querySelectorAll('.player-chip-group')]
    expect(groups.map((group) => group.querySelectorAll('.player-chip-piece').length)).toEqual([2, 1])
    expect(errors).not.toHaveBeenCalled()
  })

  it('shows a quiet second line, or what the player is doing now', () => {
    const { rerender } = render(
      <PlayerChip color="b" name="Calmo" caption="Computador" isTurn={false} captured={[]} advantage={0} />,
    )
    const chip = screen.getByRole('group', { name: 'Calmo' })
    expect(chip.querySelector('.player-chip-caption')?.textContent).toBe(', Computador')
    expect(chip.classList.contains('has-caption')).toBe(true)

    rerender(<PlayerChip color="b" name="Calmo" caption="Computador" activity="pensando" isTurn captured={[]} advantage={0} />)
    const activity = chip.querySelector('.player-chip-activity')!
    expect(activity.textContent).toBe(', pensando')
    // The blinking dots are decoration only.
    expect(activity.querySelector('.player-chip-dots')?.getAttribute('aria-hidden')).toBe('true')
    expect(chip.textContent).not.toContain('Computador')

    rerender(
      <PlayerChip
        color="b"
        name="Calmo"
        caption="Computador"
        activity="Preparando o computador"
        activityDetail="45%"
        isTurn
        captured={[]}
        advantage={0}
      />,
    )
    expect(chip.querySelector('.player-chip-activity')?.textContent).toBe(', Preparando o computador 45%')
  })

  it('has no second line by default (two friends)', () => {
    render(<PlayerChip color="w" name="Brancas" isTurn={false} captured={[]} advantage={0} />)
    const chip = screen.getByRole('group', { name: 'Brancas' })
    expect(chip.querySelector('.player-chip-caption')).toBeNull()
    expect(chip.classList.contains('has-caption')).toBe(false)
  })

  it('shows one piece per type with a count on small chips', () => {
    const { container } = render(
      <PlayerChip color="b" name="Pretas" isTurn={false} captured={['n', 'p', 'p', 'p']} advantage={6} size="sm" />,
    )
    expect(container.querySelectorAll('.player-chip-piece')).toHaveLength(2)
    expect([...container.querySelectorAll('.player-chip-count')].map((el) => el.textContent)).toEqual(['×3'])
    // Screen readers still get the full list.
    expect(container.textContent).toContain('Peças capturadas: 1 Cavalo e 3 Peões.')
  })
})

describe('PromotionPicker', () => {
  it('offers the four pieces in the mover color and chooses with a click', () => {
    const onChoose = vi.fn()
    render(<PromotionPicker open color="b" onChoose={onChoose} onCancel={vi.fn()} />)
    const group = screen.getByRole('group', { name: 'Peças para escolher' })
    const choices = within(group).getAllByRole('button')
    expect(choices.map((button) => button.textContent)).toEqual([
      'Dama 9 pontos',
      'Torre 5 pontos',
      'Bispo 3 pontos',
      'Cavalo 3 pontos',
    ])
    expect(group.querySelectorAll('.piece-glyph--b')).toHaveLength(4)
    expect(document.activeElement).toBe(choices[0])
    fireEvent.click(choices[3])
    expect(onChoose).toHaveBeenCalledWith('n')
  })

  it('moves between pieces with the arrow keys', () => {
    render(<PromotionPicker open color="w" onChoose={vi.fn()} onCancel={vi.fn()} />)
    const choices = within(screen.getByRole('group')).getAllByRole('button')
    fireEvent.keyDown(choices[0], { key: 'ArrowRight' })
    expect(document.activeElement).toBe(choices[1])
    fireEvent.keyDown(choices[1], { key: 'ArrowLeft' })
    fireEvent.keyDown(choices[0], { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(choices[3])
    fireEvent.keyDown(choices[3], { key: 'Home' })
    expect(document.activeElement).toBe(choices[0])
  })

  it('cancels with Esc or the "Cancelar" button', () => {
    const onCancel = vi.fn()
    render(<PromotionPicker open color="w" onChoose={vi.fn()} onCancel={onCancel} />)
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onCancel).toHaveBeenCalledTimes(2)
  })
})

describe('GameOverDialog', () => {
  it('shows the result, the reason and both actions', () => {
    const onPlayAgain = vi.fn()
    const onClose = vi.fn()
    render(
      <GameOverDialog
        open
        result={{ winner: 'w', reason: 'checkmate' }}
        sideToMove="b"
        onPlayAgain={onPlayAgain}
        onClose={onClose}
      />,
    )
    const dialog = screen.getByRole('dialog', { name: 'As Brancas venceram!' })
    expect(within(dialog).getByText('Fim de jogo')).toBeTruthy()
    expect(within(dialog).getByText('Xeque-mate: o Rei preto está em xeque e não tem como escapar.')).toBeTruthy()
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Jogar de novo' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Jogar de novo' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ver tabuleiro' }))
    expect(onPlayAgain).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('speaks to the human against the computer', () => {
    render(
      <GameOverDialog
        open
        result={{ winner: 'b', reason: 'checkmate' }}
        sideToMove="w"
        perspective={{ human: 'w', opponentName: 'Calmo' }}
        onPlayAgain={vi.fn()}
        onClose={vi.fn()}
      />,
    )
    const dialog = screen.getByRole('dialog', { name: 'O Calmo venceu desta vez.' })
    expect(within(dialog).getByText('Xeque-mate: o seu Rei está em xeque e não tem como escapar.')).toBeTruthy()
    // A loss is not celebrated: a quiet emblem with the human's own King, no gold winner.
    expect(dialog.querySelector('.game-over-emblem--lost .piece-glyph--w')).not.toBeNull()
    expect(dialog.querySelector('.game-over-emblem--win')).toBeNull()
  })

  it("celebrates the human's win, and either winner between friends", () => {
    const { unmount } = render(
      <GameOverDialog
        open
        result={{ winner: 'b', reason: 'checkmate' }}
        sideToMove="w"
        perspective={{ human: 'b', opponentName: 'Afiado' }}
        onPlayAgain={vi.fn()}
        onClose={vi.fn()}
      />,
    )
    const won = screen.getByRole('dialog', { name: 'Você venceu!' })
    expect(won.querySelector('.game-over-emblem--win .piece-glyph--b')).not.toBeNull()
    unmount()

    render(
      <GameOverDialog
        open
        result={{ winner: 'b', reason: 'checkmate' }}
        sideToMove="w"
        onPlayAgain={vi.fn()}
        onClose={vi.fn()}
      />,
    )
    const friends = screen.getByRole('dialog', { name: 'As Pretas venceram!' })
    expect(friends.querySelector('.game-over-emblem--win .piece-glyph--b')).not.toBeNull()
    expect(friends.querySelector('.game-over-emblem--lost')).toBeNull()
  })

  it('explains draws and accepts extra actions', () => {
    render(
      <GameOverDialog
        open
        result={{ winner: null, reason: 'stalemate' }}
        sideToMove="b"
        onPlayAgain={vi.fn()}
        onClose={vi.fn()}
        extraActions={<button type="button">Ver meu resumo</button>}
      />,
    )
    const dialog = screen.getByRole('dialog', { name: 'Empate!' })
    expect(
      within(dialog).getByText(
        'Empate por afogamento: as Pretas não podem mexer nenhuma peça, mas o Rei delas não está em xeque.',
      ),
    ).toBeTruthy()
    // Right after the main action.
    expect(within(dialog).getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Jogar de novo',
      'Ver meu resumo',
      'Ver tabuleiro',
    ])
  })

  it('renders nothing before the game ends', () => {
    render(<GameOverDialog open={false} result={null} sideToMove="w" onPlayAgain={vi.fn()} onClose={vi.fn()} />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
