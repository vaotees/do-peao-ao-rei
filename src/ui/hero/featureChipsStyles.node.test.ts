// @vitest-environment node
/**
 * Where the chips' explanation opens, read from the CSS itself (jsdom cannot lay it out; the
 * real thing is checked in a browser at 375 x 667, 375 x 812, 320 x 568, 812 x 375, 1100 x 640
 * and 1280 x 800):
 * - under the chips, over the page, so nothing moves when it opens or closes; never above them,
 *   where the main buttons are;
 * - on the home screen it spans the row of the chips and "Sobre", which sits beside the chips or
 *   above them (wrap-reverse), never under the explanation, so no tap on "Sobre" is lost to it;
 * - when it opens below the visible part of the screen, the screen can scroll far enough to show
 *   all of it, and that room stays after it closes, so nothing jumps under the next tap.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const chips = readFileSync(new URL('./FeatureChips.css', import.meta.url), 'utf8')
const home = readFileSync(new URL('../screens/HomeScreen.css', import.meta.url), 'utf8')

/** The declarations of the first rule for `selector` in `css`. */
function rule(css: string, selector: string): string {
  const start = css.indexOf(`\n${selector} {`)
  if (start < 0) throw new Error(`rule not found: ${selector}`)
  return css.slice(start, css.indexOf('}', start))
}

function valueOf(block: string, property: string): string {
  const match = block.match(new RegExp(`(?:^|[\\s;{])${property}:\\s*([^;]+);`))
  if (!match) throw new Error(`${property} not found`)
  return match[1].trim()
}

describe('Feature chips: where the explanation opens', () => {
  it('opens under its anchor, over the page, and never above it', () => {
    const tip = rule(chips, '.feature-chip-tip')
    expect(valueOf(tip, 'position')).toBe('absolute')
    expect(valueOf(tip, 'top')).toBe('calc(100% + var(--chips-tip-gap))')
    expect(tip).not.toMatch(/(?:^|[\s;{])bottom:/)
    expect(valueOf(rule(chips, '.feature-chips'), 'position')).toBe('relative')
  })

  it('keeps the gap from the chips hoverable, so the mouse can reach the explanation', () => {
    const bridge = rule(chips, '.feature-chip-tip::after')
    expect(valueOf(bridge, 'bottom')).toBe('100%')
    expect(valueOf(bridge, 'height')).toBe('calc(var(--chips-tip-gap) + 1px)')
  })

  it('scrolls a gap short of the edge, counting the slide it opens with', () => {
    expect(valueOf(rule(chips, '.feature-chip-tip'), 'scroll-margin-bottom')).toBe(
      'calc(var(--chips-tip-gap) + var(--chips-tip-slide))',
    )
    const keyframes = chips.slice(chips.indexOf('@keyframes feature-tip-in'))
    expect(keyframes.slice(0, keyframes.indexOf('}\n}'))).toContain('translateY(calc(var(--chips-tip-slide) * -1))')
  })

  it('keeps the room under the chips (set by the component) from the same top as the explanation', () => {
    const room = rule(chips, '.feature-chips::after')
    expect(valueOf(room, 'position')).toBe('absolute')
    expect(valueOf(room, 'top')).toBe(valueOf(rule(chips, '.feature-chip-tip'), 'top'))
    expect(valueOf(room, 'height')).toBe('var(--chips-room, 0px)')
    expect(valueOf(room, 'pointer-events')).toBe('none')
  })
})

describe('Home screen: "Sobre" is never under the explanation', () => {
  it('shares a row with the chips, beside them or on a line above them', () => {
    const row = rule(home, '.home-more')
    expect(valueOf(row, 'display')).toBe('flex')
    expect(valueOf(row, 'flex-wrap')).toBe('wrap-reverse')
  })

  it('the explanation spans that row: the row is its anchor, not the chips', () => {
    expect(valueOf(rule(home, '.home-more'), 'position')).toBe('relative')
    expect(valueOf(rule(home, '.home-more > .home-chips'), 'position')).toBe('static')
  })
})
