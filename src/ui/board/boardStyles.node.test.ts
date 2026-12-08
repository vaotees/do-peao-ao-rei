// @vitest-environment node
/**
 * The checkmate's finale lives in BoardView.css, and the game screen waits for it (finale.ts):
 * both must use the same factors. With prefers-reduced-motion nothing of it may move: no wave
 * and no flare (the slide itself shrinks with the duration tokens).
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { MATE_LAST_WAVE_STEP, MATE_SLOW_MOTION, MATE_WAVE_STRETCH } from './finale'

const css = readFileSync(new URL('./BoardView.css', import.meta.url), 'utf8')

function rule(selector: string, from = 0): string {
  const start = css.indexOf(`${selector} {`, from)
  if (start < 0) throw new Error(`rule not found: ${selector}`)
  return css.slice(start, css.indexOf('}', start))
}

function valueOf(block: string, property: string): string {
  const match = block.match(new RegExp(`(?:^|[\\s;{])${property}:\\s*([^;]+);`))
  if (!match) throw new Error(`${property} not found`)
  return match[1].trim()
}

describe('Checkmate finale styles', () => {
  it('uses the same slow motion and wave factors as the game screen', () => {
    const board = rule('.board')
    expect(Number(valueOf(board, '--board-mate-slow'))).toBe(MATE_SLOW_MOTION)
    expect(Number(valueOf(board, '--board-mate-stretch'))).toBe(MATE_WAVE_STRETCH)
    expect(valueOf(board, '--board-dur-mate-slide')).toBe('calc(var(--dur-move) * var(--board-mate-slow))')
    expect(valueOf(board, '--board-dur-mate-wave')).toBe('calc(var(--board-dur-wave) * var(--board-mate-stretch))')
    expect(valueOf(rule('.board--checkmate .board-piece'), 'transition-duration')).toBe('var(--board-dur-mate-slide)')
  })

  it('the waves wait for the mating move to land', () => {
    expect(valueOf(rule('.board--checkmate .board-check-wave'), 'animation')).toContain('var(--board-dur-mate-slide) forwards')
  })

  it('the game screen waits for the last of the three waves (finale.ts counts its delay)', () => {
    expect(valueOf(rule('.board--checkmate .board-check-wave'), 'animation')).toMatch(/^board-mate-wave var\(--board-dur-mate-wave\) /)
    expect(valueOf(rule('.board--checkmate .board-check-wave--echo'), 'animation-delay')).toBe(
      'calc(var(--board-dur-mate-slide) + var(--dur-medium))',
    )
    expect(valueOf(rule('.board--checkmate .board-check-wave--last'), 'animation-delay')).toBe(
      `calc(var(--board-dur-mate-slide) + var(--dur-medium) * ${MATE_LAST_WAVE_STEP})`,
    )
  })

  it('moves nothing with reduced motion', () => {
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'))
    // Every wave, the finale's included, is gone.
    expect(reduced).toMatch(/\.board-check-waves,[^{]*\{\s*display: none;/)
    // The mated King's glow does not flare: it just shows.
    const still = reduced.slice(0, reduced.indexOf('animation: none'))
    expect(still).toContain('.board--checkmate .board-check::before')
  })
})
