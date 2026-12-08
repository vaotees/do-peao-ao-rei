import { describe, expect, it } from 'vitest'
import { ChessGame } from '../../game/chessGame'
import type { MoveRecord } from '../../game/types'
import {
  capturedSummaryPt,
  describeMove,
  describeMoveAction,
  describeNewGame,
  describeResult,
  describeSelection,
  describeStatus,
  describeTurn,
  describeUndo,
  drawnColorHint,
  listPt,
  pointsPt,
  turnHint,
  type Perspective,
} from './gameText'

/** The human plays White against Calmo, or Black against Afiado. */
const AS_WHITE: Perspective = { human: 'w', opponentName: 'Calmo' }
const AS_BLACK: Perspective = { human: 'b', opponentName: 'Afiado' }

/** Plays the moves and returns the record of the last one. */
function lastRecord(moves: string[], fen?: string): MoveRecord {
  const game = new ChessGame(fen)
  let record: MoveRecord | null = null
  for (const move of moves) {
    record = game.moveFromNotation(move)
    if (!record) throw new Error(`illegal move ${move}`)
  }
  return record!
}

describe('describeMove', () => {
  it('announces a quiet move with Portuguese notation and plain words', () => {
    expect(describeMove(lastRecord(['Nf3']))).toBe('As Brancas jogaram Cf3 (Cavalo para f3).')
    expect(describeMove(lastRecord(['e4', 'e5']))).toBe('As Pretas jogaram e5 (Peão para e5).')
  })

  it('names the captured piece', () => {
    expect(describeMove(lastRecord(['e4', 'd5', 'exd5']))).toBe('As Brancas jogaram exd5 (Peão captura Peão em d5).')
  })

  it('says "Xeque!" after a check', () => {
    expect(describeMove(lastRecord(['e4', 'f6', 'Qh5+']))).toBe('As Brancas jogaram Dh5 (Dama para h5). Xeque!')
  })

  it('leaves checkmate to the result announcement', () => {
    expect(describeMove(lastRecord(['f3', 'e5', 'g4', 'Qh4#']))).toBe('As Pretas jogaram Dh4 (Dama para h4).')
  })

  it('describes castling in words', () => {
    const kingSide = lastRecord(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'O-O'])
    expect(describeMove(kingSide)).toBe('As Brancas fizeram o roque pequeno.')
    const queenSide = lastRecord(['O-O-O'], 'r3k3/8/8/8/8/8/8/4K3 b q - 0 1')
    expect(describeMoveAction(queenSide)).toBe('roque grande')
  })

  it('describes promotion and en passant', () => {
    const promotion = lastRecord(['e8=N'], '8/4P3/8/8/8/8/k7/4K3 w - - 0 1')
    expect(describeMove(promotion)).toBe('As Brancas jogaram e8=C (Peão para e8 e vira Cavalo).')
    const enPassant = lastRecord(['e4', 'a6', 'e5', 'd5', 'exd6'])
    expect(describeMoveAction(enPassant)).toBe('Peão captura Peão en passant e vai para d6')
  })
})

describe('describeSelection', () => {
  it('lists where the selected piece can go, in order, marking captures', () => {
    expect(
      describeSelection('p', 'e2', [
        { square: 'e4', capture: false },
        { square: 'e3', capture: false },
      ]),
    ).toBe('Peão em e2: 2 lances possíveis, e3 e e4.')
    expect(describeSelection('n', 'g1', [{ square: 'f3', capture: false }])).toBe('Cavalo em g1: 1 lance possível, f3.')
    expect(
      describeSelection('b', 'c4', [
        { square: 'f7', capture: true },
        { square: 'b5', capture: false },
        { square: 'd5', capture: false },
      ]),
    ).toBe('Bispo em c4: 3 lances possíveis, b5, d5 e f7 (captura).')
  })

  it('says when a piece cannot move now', () => {
    expect(describeSelection('r', 'a1', [])).toBe('Torre em a1: nenhum lance possível agora.')
  })

  it('reminds whose turn it is', () => {
    expect(describeTurn('w')).toBe('Agora é a vez das Brancas.')
  })
})

describe('describeResult', () => {
  it('names the winner of a checkmate', () => {
    expect(describeResult({ winner: 'b', reason: 'checkmate' }, 'w')).toEqual({
      title: 'As Pretas venceram!',
      reason: 'Xeque-mate: o Rei branco está em xeque e não tem como escapar.',
      announcement: 'Xeque-mate! As Pretas venceram.',
    })
  })

  it('explains stalemate for the side that cannot move', () => {
    const text = describeResult({ winner: null, reason: 'stalemate' }, 'b')
    expect(text.title).toBe('Empate!')
    expect(text.reason).toBe(
      'Empate por afogamento: as Pretas não podem mexer nenhuma peça, mas o Rei delas não está em xeque.',
    )
  })

  it('has one sentence for every draw reason', () => {
    for (const reason of ['threefold-repetition', 'fifty-move-rule', 'insufficient-material'] as const) {
      const text = describeResult({ winner: null, reason }, 'w')
      expect(text.title).toBe('Empate!')
      expect(text.reason).toMatch(/^Empate (por|pela) .+\.$/)
      expect(text.announcement).toBe(text.reason)
    }
  })
})

describe('texts against the computer (the human point of view)', () => {
  it('announces moves as "Você" and by the computer\'s name, in plain words', () => {
    expect(describeMove(lastRecord(['e4']), AS_WHITE)).toBe('Você jogou o Peão para e4.')
    expect(describeMove(lastRecord(['e4', 'Nf6']), AS_WHITE)).toBe('O Calmo jogou o Cavalo para f6.')
    expect(describeMove(lastRecord(['e4', 'd5', 'exd5', 'Qxd5']), AS_BLACK)).toBe(
      'Você capturou o Peão em d5 com a Dama.',
    )
    expect(describeMove(lastRecord(['e4', 'f6', 'Qh5+']), AS_BLACK)).toBe('O Afiado jogou a Dama para h5. Xeque!')
    expect(describeMove(lastRecord(['f3', 'e5', 'g4', 'Qh4#']), AS_WHITE)).toBe('O Calmo jogou a Dama para h4.')
    expect(describeMove(lastRecord(['e4', 'd5', 'Bc4', 'dxc4']), AS_WHITE)).toBe(
      'O Calmo capturou o Bispo em c4 com o Peão.',
    )
  })

  it('describes castling, promotion and en passant', () => {
    expect(describeMove(lastRecord(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'O-O']), AS_WHITE)).toBe(
      'Você fez o roque pequeno.',
    )
    expect(describeMove(lastRecord(['e8=Q'], '8/4P3/8/8/8/8/k7/4K3 w - - 0 1'), AS_BLACK)).toBe(
      'O Afiado jogou o Peão para e8, que virou Dama.',
    )
    expect(describeMove(lastRecord(['exd8=N'], '3r4/4P3/8/8/8/8/k7/4K3 w - - 0 1'), AS_WHITE)).toBe(
      'Você capturou a Torre em d8 com o Peão, que virou Cavalo.',
    )
    expect(describeMove(lastRecord(['e4', 'a6', 'e5', 'd5', 'exd6']), AS_BLACK)).toBe(
      'O Afiado jogou o Peão para d6 e capturou um Peão en passant.',
    )
  })

  it('says who plays now', () => {
    expect(describeStatus('w', false, AS_WHITE)).toBe('Sua vez')
    expect(describeStatus('w', true, AS_WHITE)).toBe('Xeque! Sua vez.')
    expect(describeStatus('b', false, AS_WHITE)).toBe('Vez do Calmo')
    expect(describeStatus('b', true, AS_WHITE)).toBe('Xeque! Vez do Calmo.')
    // Two friends: the colors, as in stage 1.
    expect(describeStatus('b', false)).toBe('Vez das Pretas')
    expect(describeStatus('w', true)).toBe('Xeque! Vez das Brancas.')
  })

  it('explains a tap that cannot pick a piece', () => {
    expect(describeTurn('w', AS_WHITE)).toBe('Essa peça é do computador. Você joga com as Brancas.')
    expect(describeTurn('w', AS_BLACK)).toBe('Espere um pouquinho: agora é a vez do Afiado.')
  })

  it('has a short visible hint for the same taps, and for a drawn color', () => {
    expect(turnHint('w', AS_WHITE)).toEqual(['Essa peça é do computador.', 'Você joga com as Brancas.'])
    expect(turnHint('w', AS_BLACK)).toEqual(['Espere: o Afiado está pensando.'])
    expect(turnHint('w', AS_BLACK, true)).toEqual(['Espere: o computador está se preparando.'])
    expect(turnHint('b')).toEqual(['Agora é a vez das Pretas.'])
    expect(drawnColorHint('b')).toBe('Sorteio: você joga com as Pretas.')
  })

  it('announces a new game and an undo', () => {
    expect(describeNewGame('w')).toBe('Nova partida. As Brancas começam.')
    expect(describeNewGame('w', AS_WHITE)).toBe('Nova partida contra o Calmo. Você joga com as Brancas e começa.')
    expect(describeNewGame('w', AS_BLACK)).toBe('Nova partida contra o Afiado. Você joga com as Pretas. O Afiado começa.')
    // "Sortear" says that the color was drawn.
    expect(describeNewGame('w', AS_BLACK, true)).toBe(
      'Nova partida contra o Afiado. Sorteio: você joga com as Pretas. O Afiado começa.',
    )
    expect(describeNewGame('w', AS_WHITE, true)).toBe(
      'Nova partida contra o Calmo. Sorteio: você joga com as Brancas e começa.',
    )
    expect(describeUndo(1, 'b')).toBe('Lance desfeito. Vez das Pretas.')
    expect(describeUndo(1, 'w', AS_WHITE)).toBe('Lance desfeito. Sua vez.')
    expect(describeUndo(2, 'w', AS_WHITE)).toBe('Seu lance e a resposta do Calmo foram desfeitos. Sua vez.')
  })

  it('tells the result to the human', () => {
    expect(describeResult({ winner: 'w', reason: 'checkmate' }, 'b', AS_WHITE)).toEqual({
      title: 'Você venceu!',
      reason: 'Xeque-mate: o Rei do Calmo está em xeque e não tem como escapar.',
      announcement: 'Xeque-mate! Você venceu.',
    })
    expect(describeResult({ winner: 'w', reason: 'checkmate' }, 'b', AS_BLACK)).toEqual({
      title: 'O Afiado venceu desta vez.',
      reason: 'Xeque-mate: o seu Rei está em xeque e não tem como escapar.',
      announcement: 'Xeque-mate! O Afiado venceu desta vez.',
    })
  })

  it('has a friendly draw text from the human point of view', () => {
    const humanStalemated = describeResult({ winner: null, reason: 'stalemate' }, 'w', AS_WHITE)
    expect(humanStalemated.title).toBe('Empate! Boa partida.')
    expect(humanStalemated.reason).toBe(
      'Empate por afogamento: você não pode mexer nenhuma peça, mas o seu Rei não está em xeque.',
    )
    expect(describeResult({ winner: null, reason: 'stalemate' }, 'b', AS_WHITE).reason).toBe(
      'Empate por afogamento: o Calmo não pode mexer nenhuma peça, mas o Rei dele não está em xeque.',
    )
    const repetition = describeResult({ winner: null, reason: 'threefold-repetition' }, 'w', AS_BLACK)
    expect(repetition).toEqual({
      title: 'Empate! Boa partida.',
      reason: 'Empate por repetição: a mesma posição apareceu três vezes.',
      announcement: 'Empate por repetição: a mesma posição apareceu três vezes.',
    })
  })
})

describe('small helpers', () => {
  it('pluralizes points', () => {
    expect(pointsPt(1)).toBe('1 ponto')
    expect(pointsPt(4)).toBe('4 pontos')
  })

  it('joins lists the Portuguese way', () => {
    expect(listPt([])).toBe('')
    expect(listPt(['e4'])).toBe('e4')
    expect(listPt(['e3', 'e4', 'f5'])).toBe('e3, e4 e f5')
  })

  it('summarizes captured pieces', () => {
    expect(capturedSummaryPt([])).toBe('')
    expect(capturedSummaryPt(['n'])).toBe('1 Cavalo')
    expect(capturedSummaryPt(['q', 'n', 'p', 'p'])).toBe('1 Dama, 1 Cavalo e 2 Peões')
  })
})
