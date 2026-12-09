// @vitest-environment node
/**
 * Layout rules of the game screen that jsdom cannot lay out, read from the CSS itself (the real
 * thing is checked in a browser at 375 x 812 and at 960-1100 x 700-800):
 * - phones: the thermometer's column on the left is mirrored on the right, so the board stays
 *   centered whatever anyone chose;
 * - desktop: the side column is never narrower than the four everyday controls two by two, so
 *   they never stack in four rows that take the room of the mentor's card;
 * - the card's "Por quê?" and "Dica" stay at its bottom edge when it has to scroll;
 * - short desktop windows (under 700 px of height) give the mentor's card room, and nothing
 *   jumps at 700 px;
 * - "A partida atual vai terminar." under "Jogar com um amigo" (error dialog, slow notice) has the
 *   attention tone of the same line in "Nova partida".
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const game = readFileSync(new URL('./GameScreen.css', import.meta.url), 'utf8')
const card = readFileSync(new URL('../mentor/MentorCard.css', import.meta.url), 'utf8')
const tokens = readFileSync(new URL('../../styles/tokens.css', import.meta.url), 'utf8')
const screenSource = readFileSync(new URL('./GameScreen.tsx', import.meta.url), 'utf8')

const REM = 16

/** The declarations of the first rule for `selector` in `css` (after `from`, if given). */
function rule(css: string, selector: string, from = 0): string {
  const start = css.indexOf(`${selector} {`, from)
  if (start < 0) throw new Error(`rule not found: ${selector}`)
  return css.slice(start, css.indexOf('}', start))
}

function valueOf(block: string, property: string): string {
  const match = block.match(new RegExp(`(?:^|[\\s;{])${property}:\\s*([^;]+);`))
  if (!match) throw new Error(`${property} not found`)
  return match[1].trim()
}

/** A length in px: "304px", "8.25rem" or "var(--space-3)" (from the tokens). */
function px(value: string): number {
  const token = value.match(/^var\((--[\w-]+)\)$/)?.[1]
  if (token) return px(valueOf(tokens, token))
  if (value.endsWith('rem')) return parseFloat(value) * REM
  if (value.endsWith('px')) return parseFloat(value)
  throw new Error(`not a length: ${value}`)
}

describe('Game screen layout styles', () => {
  it('keeps the board centered on phones: the thermometer column is mirrored', () => {
    const stage = rule(game, '.game-screen--compact .game-stage')
    expect(valueOf(stage, 'grid-template-columns')).toBe('var(--game-thermo-w) var(--game-board) var(--game-thermo-w)')
    const areas = valueOf(stage, 'grid-template-areas').match(/'[^']+'/g) ?? []
    expect(areas.length).toBeGreaterThan(0)
    // Every row keeps the board's column in the middle, with one column on each side.
    for (const row of areas) expect(row.slice(1, -1).trim().split(/\s+/)).toHaveLength(3)
  })

  it('never makes the desktop side column narrower than the controls two by two', () => {
    const layout = rule(game, '.game-screen--wide .game-layout')
    const sideMin = px(valueOf(layout, '--game-side-min'))
    const controls = rule(game, '.game-controls')
    const gap = px(valueOf(controls, 'gap'))
    const padding = px(valueOf(controls, 'padding'))

    // The narrower column (a small laptop) has its own, smaller minimum per control.
    const compact = game.indexOf('@container game-side (width < ')
    expect(compact).toBeGreaterThan(-1)
    const threshold = parseFloat(game.slice(compact + '@container game-side (width < '.length))
    const compactColumn = px(valueOf(rule(game, '.game-controls', compact), 'grid-template-columns').match(/min\(100%, ([\d.]+rem)\)/)![1])
    expect(2 * compactColumn + gap + 2 * padding).toBeLessThanOrEqual(sideMin)

    // Above the threshold, the regular minimum fits two by two as well.
    const regularColumn = px(valueOf(controls, 'grid-template-columns').match(/min\(100%, ([\d.]+rem)\)/)![1])
    expect(2 * regularColumn + gap + 2 * padding).toBeLessThanOrEqual(threshold)
    // The column's container is the side column itself.
    expect(valueOf(rule(game, '.game-side'), 'container')).toBe('game-side / inline-size')
  })

  it('keeps the mentor card’s buttons at its bottom edge when it scrolls', () => {
    const supports = card.indexOf('@supports (animation-timeline: scroll())')
    expect(supports).toBeGreaterThan(-1)
    const actions = rule(card, '.mentor-card .mentor-actions', supports)
    expect(valueOf(actions, 'position')).toBe('sticky')
    // Sticky offsets keep clear of the card's padding: undoing it puts the band on the edge.
    expect(valueOf(actions, 'bottom')).toBe(`calc(-1 * ${valueOf(rule(card, '.mentor-card'), 'padding')})`)
  })

  it('gives the mentor card room on short windows, and nothing jumps at 700 px', () => {
    // The same query in the CSS and in GameScreen (which folds the notation key).
    const query = screenSource.match(/SHORT_LAYOUT_QUERY = '([^']+)'/)![1]
    const start = game.indexOf(`@media ${query} {`)
    expect(start).toBeGreaterThan(-1)
    expect(query).toBe('(max-height: 699px)')

    // The padding and the gap shrink with the window's height: 12 px and 8 px at 600 px, and
    // the regular values again at 700 px.
    const regular = rule(game, '.game-screen--wide .game-layout')
    const short = rule(game, '.game-screen--wide .game-layout', start)
    const at = (value: string, height: number) => {
      const [, min, slope, offset, max] = value.match(/^clamp\((var\(--[\w-]+\)), ([\d.]+)dvh - ([\d.]+)px, (var\(--[\w-]+\))\)$/)!
      return Math.min(px(max), Math.max(px(min), (parseFloat(slope) * height) / 100 - parseFloat(offset)))
    }
    for (const property of ['--game-pad', '--game-gap']) {
      expect(at(valueOf(short, property), 700)).toBeCloseTo(px(valueOf(regular, property)))
    }
    expect(at(valueOf(short, '--game-pad'), 600)).toBe(12)
    expect(at(valueOf(short, '--game-gap'), 600)).toBe(8)

    // The move list's minimum is smaller there (the notation key is folded).
    const regularMin = valueOf(rule(game, '.game-side'), '--game-history-min').match(/^clamp\(([\d.]+rem),/)![1]
    expect(px(valueOf(rule(game, '.game-screen--wide .game-side', start), '--game-history-min'))).toBeLessThan(px(regularMin))
    expect(valueOf(rule(game, '.game-screen--wide .game-controls', start), 'padding')).toBe('var(--game-gap)')
  })

  it('says "A partida atual vai terminar." in the attention tone of "Nova partida"', () => {
    const newGame = readFileSync(new URL('../setup/NewGameDialog.css', import.meta.url), 'utf8')
    const inNewGame = rule(newGame, '.new-game-dialog .dialog-description')
    const note = rule(game, '.game-ends-note')
    expect(valueOf(note, 'color')).toBe('var(--color-warning-text)')
    for (const property of ['color', 'font-weight']) expect(valueOf(note, property)).toBe(valueOf(inNewGame, property))
  })
})
