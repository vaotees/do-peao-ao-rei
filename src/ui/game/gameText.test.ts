import { describe, expect, it } from 'vitest'
import { ChessGame } from '../../game/chessGame'
import type { MoveRecord } from '../../game/types'
import {
  capturedSummaryPt,
  describeMove,
  describeMoveAction,
  describeResult,
  describeSelection,
  describeTurn,
  listPt,
  pointsPt,
} from './gameText'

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
