// @vitest-environment node
/**
 * Focus style of the move list, read from the CSS itself (jsdom applies no masks and draws no
 * outlines; the real thing is checked in a browser, on a desktop and at 375 px): the list fades its
 * rows out at the top with a mask, which would also hide the global focus ring drawn around it.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const moveHistoryCss = readFileSync(new URL('./MoveHistory.css', import.meta.url), 'utf8')
const globalCss = readFileSync(new URL('../../styles/global.css', import.meta.url), 'utf8')

/** The declarations of the rule for exactly `selector` (written at the start of a line). */
function rule(css: string, selector: string): string {
  const start = css.split('\n').findIndex((line) => line === `${selector} {`)
  if (start < 0) throw new Error(`rule not found: ${selector}`)
  const from = css.split('\n').slice(0, start).join('\n').length
  return css.slice(css.indexOf('{', from) + 1, css.indexOf('}', from))
}

describe('Move list focus style', () => {
  it('shows the keyboard focus ring inside the list, where its fade mask cannot hide it', () => {
    // The global ring: 3px in the focus color, drawn outside the box...
    expect(rule(globalCss, ':focus-visible')).toMatch(/outline: 3px solid var\(--color-focus\);/)
    // ...which the list's mask (the rows fading under the column names) clips away.
    expect(rule(moveHistoryCss, '.history-scroll')).toMatch(/(?:^|\s)mask-image: linear-gradient\(/)
    // On the list the ring goes inside, as far in as it is wide, and the fade gives way to it.
    const focus = rule(moveHistoryCss, '.history-scroll:focus-visible')
    expect(focus).toMatch(/(?:^|\s)outline-offset: -3px;/)
    expect(focus).toMatch(/(?:^|\s)-webkit-mask-image: none;/)
    expect(focus).toMatch(/(?:^|\s)mask-image: none;/)
    // The ring keeps the global look: its width and the focus color token.
    expect(focus).not.toMatch(/(?:^|\s)outline(?:-color|-width|-style)?:|#[\da-f]{3,8}\b|rgba?\(|hsla?\(/i)
  })
})
