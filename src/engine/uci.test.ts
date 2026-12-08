import { describe, expect, it } from 'vitest'
import { parseBestMove, parseInfo } from './uci'

describe('parseInfo', () => {
  it('parses a centipawn line with multipv and pv', () => {
    const info = parseInfo(
      'info depth 12 seldepth 14 multipv 1 score cp 31 nodes 12743 nps 140032 hashfull 4 time 91 pv e2e4 c7c5 b1c3',
    )
    expect(info).toEqual({ depth: 12, multipv: 1, score: { kind: 'cp', value: 31 }, bound: null, pv: ['e2e4', 'c7c5', 'b1c3'] })
  })

  it('parses negative scores and other multipv indexes', () => {
    const info = parseInfo('info depth 10 seldepth 15 multipv 2 score cp -53 nodes 11587 pv g1h3 d7d5')
    expect(info?.multipv).toBe(2)
    expect(info?.score).toEqual({ kind: 'cp', value: -53 })
  })

  it('parses mate scores, including "mate 0" for a checkmated side', () => {
    expect(parseInfo('info depth 8 seldepth 2 multipv 1 score mate 1 nodes 241 pv d8h4')?.score).toEqual({ kind: 'mate', moves: 1 })
    expect(parseInfo('info depth 9 score mate -3 pv e1e2')?.score).toEqual({ kind: 'mate', moves: -3 })
    const mated = parseInfo('info depth 0 score mate 0')
    expect(mated).toEqual({ depth: 0, multipv: 1, score: { kind: 'mate', moves: 0 }, bound: null, pv: [] })
  })

  it('flags lower and upper bounds', () => {
    expect(parseInfo('info depth 13 seldepth 19 multipv 1 score cp -36 upperbound nodes 44839 pv e7e6')?.bound).toBe('upper')
    expect(parseInfo('info depth 13 multipv 1 score cp 50 lowerbound nodes 1 pv e2e4')?.bound).toBe('lower')
  })

  it('ignores lines without a score and info strings', () => {
    expect(parseInfo('info depth 1 currmove e2e4 currmovenumber 1')).toBeNull()
    expect(parseInfo('info string NNUE evaluation using nn-1111.nnue')).toBeNull()
    expect(parseInfo('readyok')).toBeNull()
  })
})

describe('parseBestMove', () => {
  it('parses the move and the ponder move', () => {
    expect(parseBestMove('bestmove e2e4 ponder c7c5')).toEqual({ move: 'e2e4', ponder: 'c7c5' })
    expect(parseBestMove('bestmove e7e8q')).toEqual({ move: 'e7e8q', ponder: null })
  })

  it('returns a null move when there is no legal move', () => {
    expect(parseBestMove('bestmove (none)')).toEqual({ move: null, ponder: null })
  })

  it('returns undefined for other lines', () => {
    expect(parseBestMove('info depth 1')).toBeUndefined()
  })
})
