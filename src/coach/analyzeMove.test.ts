import { describe, expect, it } from 'vitest'
import { analyzeMove } from './analyzeMove'

describe('analyzeMove', () => {
  it('detects a knight fork on king and rook (Nc7+)', () => {
    // White knight b5 jumps to c7: check on e8 and attack on the a8 rook.
    const fen = 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1'
    const facts = analyzeMove(fen, 'Nc7+')
    expect(facts.check).toBe(true)
    expect(facts.fork?.attacker).toEqual({ piece: 'n', color: 'w', square: 'c7' })
    expect(facts.fork?.targets.map((t) => t.square).sort()).toEqual(['a8', 'e8'])
  })

  it('detects a royal fork: check plus queen and rook (Nf6+)', () => {
    // White knight g4 jumps to f6: attacks the e8 king, the d7 queen and the h7 rook.
    const fen = '4k3/3q3r/8/8/6N1/8/8/4K3 w - - 0 1'
    const facts = analyzeMove(fen, { from: 'g4', to: 'f6' })
    expect(facts.fork?.targets.map((t) => t.piece).sort()).toEqual(['k', 'q', 'r'])
  })

  it('flags a piece left hanging (the moved piece can be taken for free)', () => {
    // After 1.e4 e5, 2.Ba6?? puts the bishop where the b7 pawn takes it for free.
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
    const facts = analyzeMove(fen, 'Ba6')
    expect(facts.hangingAfter).toEqual([
      { piece: 'b', color: 'w', square: 'a6', gain: 3, attacker: 'b7', attackerPiece: 'p', defended: false },
    ])
    expect(facts.expectedMaterialLoss).toBe(3)
  })

  it('an even trade is not a piece left hanging: it is a capture that can be taken back', () => {
    const trades: Array<[string, string, { gain: number; attacker: string; attackerPiece: string }]> = [
      // Queen's Gambit: 3.cxd5 exd5.
      ['rnbqkbnr/ppp2ppp/4p3/3p4/2PP4/8/PP2PPPP/RNBQKBNR w KQkq - 0 3', 'cxd5', { gain: 1, attacker: 'e6', attackerPiece: 'p' }],
      // Bishop takes the f6 Knight, the g7 pawn (or the Queen) takes back.
      ['rnbqkb1r/ppp2ppp/4pn2/3p2B1/2PP4/2N5/PP2PPPP/R2QKBNR w KQkq - 2 4', 'Bxf6', { gain: 3, attacker: 'g7', attackerPiece: 'p' }],
      // Exchange Ruy Lopez: 4.Bxc6 dxc6.
      ['r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 4', 'Bxc6', { gain: 3, attacker: 'b7', attackerPiece: 'p' }],
      // Scandinavian: 2.exd5 Qxd5.
      ['rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'exd5', { gain: 1, attacker: 'd8', attackerPiece: 'q' }],
    ]
    for (const [fen, san, recapture] of trades) {
      const facts = analyzeMove(fen, san)
      expect(facts.hangingAfter).toEqual([])
      expect(facts.recapture).toEqual(recapture)
    }
  })

  it('a capture that loses more than it wins still leaves the piece hanging', () => {
    const facts = analyzeMove('4k3/8/5n2/3p4/8/8/3Q4/4K3 w - - 0 1', 'Qxd5')
    expect(facts.materialGain).toBe(1)
    expect(facts.hangingAfter).toMatchObject([{ piece: 'q', square: 'd5', gain: 9, attacker: 'f6', attackerPiece: 'n', defended: false }])
    expect(facts.recapture).toBeUndefined()
    // Bishop takes a defended Rook: taken back, but White still comes out 2 points ahead.
    const exchange = analyzeMove('4k3/8/2p5/3r4/8/8/6B1/4K3 w - - 0 1', 'Bxd5')
    expect(exchange.hangingAfter).toEqual([])
    expect(exchange.recapture).toEqual({ gain: 3, attacker: 'c6', attackerPiece: 'p' })
  })

  it('a piece whose capture allows a checkmate in one is not offered as hanging', () => {
    // 1...Bb5: Rxb5 would allow Rd1#, so the Bishop is "poisoned", not hanging.
    const facts = analyzeMove('3r2k1/5ppp/2b5/8/8/8/P4PPP/1R4K1 b - - 0 1', 'Bb5')
    expect(facts.hangingAfter).toEqual([])
    // With an escape square for the white King (h3), the Bishop is simply lost.
    const safe = analyzeMove('3r2k1/5ppp/2b5/8/8/7P/P4PP1/1R4K1 b - - 0 1', 'Bb5')
    expect(safe.hangingAfter.map((h) => h.square)).toEqual(['b5'])
  })

  it('sees a checkmate in one the move allows even without the engine (chess.js)', () => {
    const facts = analyzeMove('rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2', 'g4')
    expect(facts.allowsMate).toEqual({ inMoves: 1 })
    expect(facts.refutation).toMatchObject({ san: 'Qh4#', uci: 'd8h4', piece: 'q', givesMate: true })
    expect(analyzeMove('rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2', 'e3').allowsMate).toBeUndefined()
  })

  it('knows when the position had a forced mate (engine best score)', () => {
    const facts = analyzeMove('k7/2K5/8/8/8/8/8/1Q6 w - - 0 1', 'b1b6', {
      bestScore: { kind: 'mate', moves: 2 },
      moveScore: { kind: 'cp', value: 0 },
      pv: ['b1b6'],
    })
    expect(facts.bestMate).toEqual({ inMoves: 2 })
    expect(facts.stalemate).toBe(true)
  })

  it('flags a defender that leaves another piece hanging', () => {
    // The c3 knight is attacked by the d4 pawn and defended only by the b2 pawn:
    // pushing b2-b4 leaves it hanging.
    const fen = '4k3/8/8/8/3p4/2N5/1P6/4K3 w - - 0 1'
    const facts = analyzeMove(fen, 'b4')
    expect(facts.hangingAfter.map((h) => h.square)).toEqual(['c3'])
  })

  it('reports captures, development and center control', () => {
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    const knight = analyzeMove(start, 'Nf3')
    expect(knight.development).toBe(true)
    expect(knight.centerSquares.sort()).toEqual(['d4', 'e5'])
    const pawn = analyzeMove(start, 'e4')
    expect(pawn.centerSquares.sort()).toEqual(['d5', 'e4'])
    expect(pawn.development).toBe(false)
    const capture = analyzeMove('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', 'exd5')
    expect(capture.capture).toEqual({ piece: 'p', color: 'b', square: 'd5' })
    expect(capture.materialGain).toBe(1)
  })

  it('reports castling, promotion and en passant', () => {
    const castle = analyzeMove('4k3/8/8/8/8/8/8/4K2R w K - 0 1', 'O-O')
    expect(castle.castle).toBe('king')
    const promo = analyzeMove('4k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'a8=Q+')
    expect(promo.promotion).toBe('q')
    expect(promo.materialGain).toBe(8)
    const ep = analyzeMove('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2', 'exd6')
    expect(ep.capture).toEqual({ piece: 'p', color: 'b', square: 'd5' })
  })

  it('reports check and checkmate (Fool’s Mate)', () => {
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2'
    const facts = analyzeMove(fen, 'd8h4')
    expect(facts.san).toBe('Qh4#')
    expect(facts.check).toBe(true)
    expect(facts.checkmate).toBe(true)
  })

  it('creates threats: a new winning attack for next turn', () => {
    // White rook a1 to a5 attacks the undefended black knight e5 along the 5th rank.
    const fen = '4k3/8/8/4n3/8/8/8/R3K3 w - - 0 1'
    const facts = analyzeMove(fen, 'Ra5')
    expect(facts.threats.map((t) => [t.target.square, t.attacker.square, t.gain])).toEqual([['e5', 'a5', 3]])
  })

  it('uses the engine line for the refutation, allowed mate and expected loss', () => {
    // 1.f3 e5 2.g4?? allows Qh4#
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2'
    const facts = analyzeMove(fen, 'g4', {
      bestScore: { kind: 'cp', value: -60 },
      moveScore: { kind: 'mate', moves: -1 },
      pv: ['g2g4', 'd8h4'],
    })
    expect(facts.allowsMate).toEqual({ inMoves: 1 })
    expect(facts.refutation).toMatchObject({ san: 'Qh4#', givesMate: true, givesCheck: true })
    // A mate is never turned into points: the allowed mate is its own fact.
    expect(facts.evalLossCp).toBeUndefined()
  })

  it('never measures a missed mate in points', () => {
    // Rd8# is mate in one; h3 keeps a big material lead but lets the mate go.
    const facts = analyzeMove('7k/6pp/8/8/8/8/5PPP/3R2K1 w - - 0 1', 'h2h3', {
      bestScore: { kind: 'mate', moves: 1 },
      bestMove: 'd1d8',
      moveScore: { kind: 'cp', value: 838 },
      pv: ['h2h3', 'h7h6'],
    })
    expect(facts.bestMate).toEqual({ inMoves: 1 })
    expect(facts.evalLossCp).toBeUndefined()
    // Between two evaluations in centipawns, the loss is measured as before.
    const cp = analyzeMove('7k/6pp/8/8/8/8/5PPP/3R2K1 w - - 0 1', 'h2h3', {
      bestScore: { kind: 'cp', value: 900 },
      moveScore: { kind: 'cp', value: 838 },
    })
    expect(cp.evalLossCp).toBe(62)
  })

  it('estimates material loss along the engine line (recaptures included)', () => {
    // White queen takes a pawn defended by a knight: Qxd5?? Nxd5 loses the queen for a pawn.
    const fen = '4k3/8/5n2/3p4/8/8/3Q4/4K3 w - - 0 1'
    const facts = analyzeMove(fen, 'Qxd5', {
      bestScore: { kind: 'cp', value: 600 },
      moveScore: { kind: 'cp', value: -300 },
      pv: ['d2d5', 'f6d5', 'e1e2'],
    })
    expect(facts.refutation).toMatchObject({ san: 'Nxd5', capture: { piece: 'q', square: 'd5' } })
    expect(facts.expectedMaterialLoss).toBe(9)
    expect(facts.materialGain).toBe(1)
  })

  it('notices when a move rescues a piece that was in danger', () => {
    // The c3 knight is attacked by the b4 pawn; Ne4 takes it to safety.
    const fen = '4k3/8/8/8/1p6/2N5/8/4K3 w - - 0 1'
    expect(analyzeMove(fen, 'Ne4').rescued).toEqual({ piece: 'n', color: 'w', square: 'e4' })
    expect(analyzeMove(fen, 'Kd2').rescued).toBeUndefined()
  })

  it('throws on illegal moves', () => {
    expect(() => analyzeMove('4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'e2e4')).toThrow()
  })
})
