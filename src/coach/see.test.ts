import { describe, expect, it } from 'vitest'
import { bestCaptureGain, captureAllowsMate, otherSideToMoveFen, passTurnFen, seeCapture, winnablePieces } from './see'
import { computeRadar } from './radar'

describe('static exchange evaluation', () => {
  it('wins an undefended piece outright', () => {
    // Black pawn d6 takes the undefended white knight e5.
    const fen = '4k3/8/3p4/4N3/8/8/8/4K3 b - - 0 1'
    expect(seeCapture(fen, 'd6', 'e5')).toBe(3)
  })

  it('accounts for recaptures (pawn takes defended knight = +2 net)', () => {
    // Knight e5 defended by pawn d4; black pawn d6 takes: +3 -1 = +2
    const fen = '4k3/8/3p4/4N3/3P4/8/8/4K3 b - - 0 1'
    expect(seeCapture(fen, 'd6', 'e5')).toBe(2)
  })

  it('does not like losing exchanges (queen takes defended pawn = -8)', () => {
    // Black queen d4 takes the c3 pawn, which is defended by the b2 pawn: +1 -9.
    const fen = '4k3/8/8/8/3q4/2P5/1P6/4K3 b - - 0 1'
    expect(seeCapture(fen, 'd4', 'c3')).toBe(1 - 9)
    expect(bestCaptureGain(fen, 'c3').gain).toBe(0)
  })

  it('respects pins (a pinned defender cannot recapture)', () => {
    // White: Ke1, Nd2 pinned by the black bishop b4, Bc4 attacked by the black rook c8 and
    // "defended" only by the pinned knight.
    const fen = '2r1k3/8/8/8/1bB5/8/3N4/4K3 b - - 0 1'
    // Nd2 is pinned (b4-e1 diagonal), so Rxc4 wins the bishop for free.
    expect(seeCapture(fen, 'c8', 'c4')).toBe(3)
  })

  it('handles x-ray recaptures through the capture square', () => {
    // Doubled rooks: black Rd8, Rd7 vs white Qd4 defended by Rd1: Rxd4 Rxd4 Rxd4 -> black wins Q+R for R = +9
    const fen = '3rk3/3r4/8/8/3Q4/8/8/3RK3 b - - 0 1'
    expect(seeCapture(fen, 'd7', 'd4')).toBe(9)
  })

  it('passes the turn only when not in check', () => {
    expect(passTurnFen('4k3/8/8/8/8/8/8/4K2R w - - 0 1')).toMatch(/ b /)
    expect(passTurnFen('4k3/8/8/8/8/8/8/4K2r w - - 0 1')).toBeNull()
  })

  it('lists winnable pieces, most valuable gain first', () => {
    // Black to move: can win the undefended white rook a5 with the queen a8? and knight e5 with pawn d6.
    const fen = 'q3k3/8/3p4/R3N3/8/8/8/4K3 b - - 0 1'
    const list = winnablePieces(fen, 'w')
    expect(list.map((x) => x.square)).toEqual(['a5', 'e5'])
    expect(list[0].gain).toBe(5)
  })
})

describe('radar', () => {
  it('flags my hanging piece and the enemy piece I can win', () => {
    // White to move. White knight c3 attacked by black pawn b4 (undefended -> danger), and the
    // h3 pawn could be taken by the bishop (danger, smaller gain).
    // Black bishop g4 undefended and attacked by white pawn h3 -> opportunity.
    const fen = '4k3/8/8/8/1p4b1/2N4P/8/4K3 w - - 0 1'
    const radar = computeRadar(fen, 'w')
    expect(radar.danger.map((d) => d.square)).toEqual(['c3', 'h3'])
    expect(radar.opportunity.map((o) => o.square)).toEqual(['g4'])
  })

  it('does not flag well-defended pieces', () => {
    // Knight c3 defended by pawn b2 and attacked by a black knight: equal trade -> not danger.
    const fen = '4k3/8/8/8/8/2N5/1P1n4/4K3 w - - 0 1'
    expect(computeRadar(fen, 'w').danger).toEqual([])
  })

  it('still shows the danger while I am in check (a Knight fork with check)', () => {
    // The c2 Knight checks the e1 King and attacks the a1 Rook.
    const fen = 'r3k3/8/8/8/8/8/2n5/R3K3 w Q - 0 1'
    expect(passTurnFen(fen)).toBeNull() // never for an engine...
    expect(otherSideToMoveFen(fen)).toBe('r3k3/8/8/8/8/8/2n5/R3K3 b Q - 0 1') // ...but fine for chess.js exchanges
    expect(computeRadar(fen, 'w').danger).toMatchObject([{ square: 'a1', piece: 'r', gain: 5, attacker: 'c2' }])
  })

  it('never offers a "poisoned" piece whose capture allows a checkmate in one', () => {
    // After 1...Bb5, Rxb5 allows Rd1# (the white King has no escape square).
    const poisoned = '3r2k1/5ppp/8/1b6/8/8/P4PPP/1R4K1 w - - 1 2'
    expect(captureAllowsMate(poisoned, 'b1', 'b5')).toBe(true)
    expect(bestCaptureGain(poisoned, 'b5')).toEqual({ gain: 0, from: null })
    expect(computeRadar(poisoned, 'w').opportunity).toEqual([])
    // With h3 played, the King can escape: the Bishop is a real opportunity.
    const safe = '3r2k1/5ppp/8/1b6/8/7P/P4PP1/1R4K1 w - - 1 2'
    expect(captureAllowsMate(safe, 'b1', 'b5')).toBe(false)
    expect(computeRadar(safe, 'w').opportunity.map((o) => o.square)).toEqual(['b5'])
  })
})
