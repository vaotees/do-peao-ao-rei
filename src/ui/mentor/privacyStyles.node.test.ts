// @vitest-environment node
/**
 * Privacy guards on CSS that jsdom cannot render. The hot-seat curtain must hide the board and
 * the previous player's help by itself: an opaque cover, never a translucent one that relies on
 * backdrop-filter (missing on some devices, with "reduce transparency", or glitching at the
 * screen edges, which let a hanging-piece warning be read behind the curtain).
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

function ruleBody(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`)
  if (start < 0) throw new Error(`CSS rule not found: ${selector}`)
  return css.slice(start, css.indexOf('}', start))
}

const curtainCss = readFileSync(new URL('./Curtain.css', import.meta.url), 'utf8')

describe('Curtain styles', () => {
  it('covers the screen with an opaque background, not a see-through blur', () => {
    const panel = ruleBody(curtainCss, '.modal-layer .modal-panel.curtain')
    expect(panel).toMatch(/inset:\s*0;/)
    // The last background layer is the solid page color, never mixed with transparency.
    expect(panel).toMatch(/background:[^;]*\n\s*var\(--color-bg\);/)
    expect(panel).not.toMatch(/var\(--color-bg\)\s*\d+%/)
    expect(panel).not.toMatch(/backdrop-filter/)
    expect(panel).not.toMatch(/(^|[\s;])opacity\s*:/)
  })

  it('hides nothing behind a scrim that could be see-through', () => {
    expect(curtainCss).toMatch(/:has\(> \.modal-panel\.curtain\) > \.modal-scrim \{\s*display: none;/)
  })
})
