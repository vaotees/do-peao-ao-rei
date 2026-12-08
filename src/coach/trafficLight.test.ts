import { describe, expect, it } from 'vitest'
import type { PvLine, Score } from '../engine/types'
import { classifyLines, classifyMove } from './trafficLight'

const cp = (value: number): Score => ({ kind: 'cp', value })
const mate = (moves: number): Score => ({ kind: 'mate', moves })
const line = (move: string, score: Score, rank = 1): PvLine => ({ rank, depth: 10, score, exact: true, pv: [move] })

describe('classifyMove (semáforo)', () => {
  it('is green within 50 cp of the best move', () => {
    expect(classifyMove(cp(30), cp(30))).toBe('good')
    expect(classifyMove(cp(-20), cp(30))).toBe('good') // exactly best - 50
  })

  it('is amber between 51 and 199 cp worse', () => {
    expect(classifyMove(cp(-21), cp(30))).toBe('ok')
    expect(classifyMove(cp(-169), cp(30))).toBe('ok') // best - 199
  })

  it('is red at 200 cp or more below the best', () => {
    expect(classifyMove(cp(-170), cp(30))).toBe('bad') // exactly best - 200
    expect(classifyMove(cp(-600), cp(250))).toBe('bad')
  })

  it('is red when the move allows a forced mate that was avoidable', () => {
    expect(classifyMove(mate(-1), cp(-300))).toBe('bad')
    expect(classifyMove(mate(-6), cp(0))).toBe('bad')
  })

  it('treats delivering mate as the best possible outcome', () => {
    expect(classifyMove(mate(1), mate(1))).toBe('good')
    expect(classifyMove(mate(3), mate(1))).toBe('good') // still a forced mate, 2 moves slower
    expect(classifyMove(cp(900), mate(2))).toBe('bad') // misses a forced mate
  })

  it('never shows green when every move gets mated', () => {
    expect(classifyMove(mate(-5), mate(-5))).toBe('ok')
    expect(classifyMove(mate(-2), mate(-5))).toBe('bad') // speeds up the mate
  })

  it('treats a move better than the cached best as green', () => {
    expect(classifyMove(cp(120), cp(40))).toBe('good')
  })
})

describe('classifyLines', () => {
  it('classifies each root move against the best known score', () => {
    const result = classifyLines([line('g1f3', cp(24)), line('g1h3', cp(-53), 2), line('b1a3', cp(-300), 3)], cp(31))
    expect(Object.fromEntries(result)).toEqual({ g1f3: 'good', g1h3: 'ok', b1a3: 'bad' })
  })

  it('uses the best line when it beats the cached best score', () => {
    const result = classifyLines([line('d1h5', cp(400)), line('d1d2', cp(150), 2)], cp(20))
    expect(result.get('d1h5')).toBe('good')
    expect(result.get('d1d2')).toBe('bad')
  })

  it('works without a cached best', () => {
    expect(Object.fromEntries(classifyLines([line('e2e4', cp(10))], null))).toEqual({ e2e4: 'good' })
  })
})
