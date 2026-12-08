// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { TemplateExplainer } from '../coach/TemplateExplainer'
import type { Explainer, GameLessonFacts } from '../coach/types'
import { ChessGame } from '../game/chessGame'
import type { MoveRecord } from '../game/types'
import {
  buildSummary,
  createSeatStats,
  lessonFacts,
  playedMoveLight,
  playedMovesToJudge,
  recordAvoided,
  recordBestMove,
  recordLights,
} from './summary'

function play(moves: string[], fen?: string): { history: MoveRecord[]; fen: string } {
  const game = new ChessGame(fen)
  for (const move of moves) if (!game.moveFromNotation(move)) throw new Error(`illegal move ${move}`)
  const snapshot = game.snapshot()
  return { history: snapshot.history, fen: snapshot.fen }
}

describe('private summary facts', () => {
  it('counts the played moves the seat analysed and the good ones', () => {
    const game = play(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'])
    const stats = createSeatStats()
    const [e4, , nf3, , bb5] = game.history
    recordBestMove(stats, e4.fenBefore, 'e2e4') // best move played: good
    recordLights(stats, nf3.fenBefore, new Map([['g1f3', 'ok']]))
    recordLights(stats, bb5.fenBefore, new Map([['f1b5', 'good']]))
    const facts = lessonFacts(game.history, game.fen, 'w', stats)
    expect(facts).toMatchObject({ movesPlayed: 3, analysedMoves: 3, goodMoves: 2 })
    // Black has no records at all.
    expect(lessonFacts(game.history, game.fen, 'b', stats)).toMatchObject({ movesPlayed: 2, analysedMoves: 0, goodMoves: 0 })
  })

  it('counts a mistake avoided only while its position is still on the line', () => {
    const game = play(['e4', 'e5', 'Bc4'])
    const stats = createSeatStats()
    recordAvoided(stats, game.history[2].fenBefore, 'f1a6')
    recordAvoided(stats, game.history[2].fenBefore, 'f1a6') // same move twice counts once
    recordAvoided(stats, 'a position that was taken back', 'e2e4')
    expect(lessonFacts(game.history, game.fen, 'w', stats).mistakesAvoided).toBe(1)
  })

  it('a risky move taken back after the warning, then played anyway, is no mistake avoided', () => {
    const game = play(['e4', 'e5', 'Ba6'])
    const stats = createSeatStats()
    recordAvoided(stats, game.history[2].fenBefore, 'f1a6')
    expect(lessonFacts(game.history, game.fen, 'w', stats).mistakesAvoided).toBe(0)
    // Still on the board (the player has not moved yet): it counts.
    const now = play(['e4', 'e5'])
    expect(lessonFacts(now.history, now.fen, 'w', stats).mistakesAvoided).toBe(1)
  })

  it('finds a piece left hanging and captured, a fork, castling and development', () => {
    // 1.e4 e5 2.Ba6?? bxa6: the bishop was left hanging and taken.
    const lost = lessonFacts(play(['e4', 'e5', 'Ba6', 'bxa6']).history, '', 'w', createSeatStats())
    expect(lost.piecesLost).toEqual([{ moveNumber: 2, san: 'Ba6', moved: 'b', to: 'a6', piece: 'b', square: 'a6' }])
    // 1.e4 e5 2.Qh5 Nc6 3.Qxe5+?? Nxe5: a Pawn won, the Queen lost.
    const queen = lessonFacts(play(['e4', 'e5', 'Qh5', 'Nc6', 'Qxe5+', 'Nxe5']).history, '', 'w', createSeatStats())
    expect(queen.piecesLost).toEqual([{ moveNumber: 3, san: 'Qxe5+', moved: 'q', to: 'e5', piece: 'q', square: 'e5' }])
    const fork = lessonFacts(play(['Nc7+'], 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1').history, '', 'w', createSeatStats())
    expect(fork.forks).toEqual([{ moveNumber: 1, san: 'Nc7+', attacker: 'n', to: 'c7', targets: expect.arrayContaining(['k', 'r']) }])
    const opening = lessonFacts(play(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'O-O']).history, '', 'w', createSeatStats())
    expect(opening.castled).toEqual({ moveNumber: 4, side: 'king' })
    expect(opening.developedPieces).toBe(2)
    const mate = lessonFacts(play(['f3', 'e5', 'g4', 'Qh4#']).history, '', 'b', createSeatStats())
    expect(mate.gaveMate).toEqual({ moveNumber: 2, san: 'Qh4#', piece: 'q', to: 'h4' })
    expect(lessonFacts(play(['f3', 'e5', 'g4', 'Qh4#']).history, '', 'w', createSeatStats()).mated).toEqual({
      moveNumber: 2,
      piece: 'q',
      to: 'h4',
      after: { moved: 'p', to: 'g4' },
    })
  })

  it('a pawn taken by the mating move is no "piece lost": the mate is the lesson', async () => {
    // Scholar's mate: 3...Nf6?? 4.Qxf7#.
    const game = play(['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#'])
    const facts = lessonFacts(game.history, game.fen, 'b', createSeatStats())
    expect(facts.piecesLost).toEqual([])
    expect(facts.mated).toEqual({ moveNumber: 4, piece: 'q', to: 'f7', after: { moved: 'n', to: 'f6' } })
    const summary = await buildSummary(game.history, game.fen, 'b', createSeatStats(), new TemplateExplainer())
    expect(summary.lesson).toBe(
      'No lance 4, depois que seu Cavalo foi para f6, o adversário deu xeque-mate com a Dama em f7. Antes de cada lance, confira se o adversário consegue atacar o seu Rei.',
    )
  })

  it('an even trade is not a piece lost', () => {
    for (const moves of [
      ['d4', 'd5', 'c4', 'e6', 'cxd5', 'exd5'],
      ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Bxc6', 'dxc6'],
      ['e4', 'd5', 'exd5', 'Qxd5'],
      ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'd5', 'Bg5', 'Be7', 'Bxf6', 'Bxf6'],
    ]) {
      expect(lessonFacts(play(moves).history, '', 'w', createSeatStats()).piecesLost).toEqual([])
    }
  })

  it('a piece given up by a move the engine judged good is no piece lost (a sound sacrifice)', () => {
    const game = play(['e4', 'e5', 'Ba6', 'bxa6'])
    const best = createSeatStats()
    recordBestMove(best, game.history[2].fenBefore, 'f1a6')
    expect(lessonFacts(game.history, '', 'w', best).piecesLost).toEqual([])
    const green = createSeatStats()
    recordLights(green, game.history[2].fenBefore, new Map([['f1a6', 'good']]))
    expect(lessonFacts(game.history, '', 'w', green).piecesLost).toEqual([])
    const red = createSeatStats()
    recordLights(red, game.history[2].fenBefore, new Map([['f1a6', 'bad']]))
    expect(lessonFacts(game.history, '', 'w', red).piecesLost).toHaveLength(1)
  })

  it('counts each Knight and Bishop brought out once, even when it goes home and comes back', () => {
    const facts = lessonFacts(play(['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Nc3']).history, '', 'w', createSeatStats())
    expect(facts.developedPieces).toBe(2)
  })
})

describe('played moves still to judge', () => {
  it('lists the seat’s own moves played where its mentor knew the best move, most recent first', () => {
    const game = play(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4'])
    const [e4, , nf3, , bb5, , ba4] = game.history
    const stats = createSeatStats()
    recordBestMove(stats, e4.fenBefore, 'e2e4') // the best move: good, nothing to judge
    recordBestMove(stats, nf3.fenBefore, 'b1c3') // not played: to judge
    recordBestMove(stats, bb5.fenBefore, 'f1c4') // not played, but already judged
    recordLights(stats, bb5.fenBefore, new Map([['f1b5', 'ok']]))
    recordBestMove(stats, ba4.fenBefore, 'b5c6') // to judge
    expect(playedMovesToJudge(game.history, 'w', stats).map((m) => m.san)).toEqual(['Ba4', 'Nf3'])
    expect(playedMovesToJudge(game.history, 'b', stats)).toEqual([]) // never another seat's moves
    expect(playedMoveLight(stats, e4)).toBe('good')
    expect(playedMoveLight(stats, nf3)).toBeUndefined()
    // Once judged, a move counts like any other.
    recordLights(stats, nf3.fenBefore, new Map([['g1f3', 'ok']]))
    recordLights(stats, ba4.fenBefore, new Map([['b5a4', 'good']]))
    expect(playedMovesToJudge(game.history, 'w', stats)).toEqual([])
    expect(lessonFacts(game.history, game.fen, 'w', stats)).toMatchObject({ movesPlayed: 4, analysedMoves: 4, goodMoves: 2 })
  })
})

describe('buildSummary', () => {
  it('words the lesson with the explainer, from the most instructive fact', async () => {
    const game = play(['e4', 'e5', 'Ba6', 'bxa6'])
    const summary = await buildSummary(game.history, game.fen, 'w', createSeatStats(), new TemplateExplainer())
    expect(summary).toMatchObject({ goodMoves: 0, analysedMoves: 0, mistakesAvoided: 0, movesPlayed: 2 })
    expect(summary.lesson).toBe(
      'No lance 2, seu Bispo foi para a6, ficou pendurado e foi capturado. Antes de cada lance, confira se alguma peça sua fica sem defesa.',
    )
    expect(summary.lessonTerms).toEqual(['peca-pendurada'])
  })

  it('falls back to the template lesson when the explainer has none or fails', async () => {
    const game = play(['e4'])
    const bare: Explainer = { narrate: async () => ({ text: '', tone: 'info', terms: [] }), warn: async () => ({ text: '', tone: 'info', terms: [] }), hint: async () => ({ text: '', tone: 'info', terms: [] }) }
    const failing: Explainer = { ...bare, lesson: async (_facts: GameLessonFacts) => Promise.reject(new Error('offline')) }
    const expected = 'Você jogou 1 lance nesta partida. Cada partida ensina algo novo: na próxima, observe também os lances do adversário.'
    expect((await buildSummary(game.history, game.fen, 'w', createSeatStats(), bare)).lesson).toBe(expected)
    expect((await buildSummary(game.history, game.fen, 'w', createSeatStats(), failing)).lesson).toBe(expected)
  })
})
