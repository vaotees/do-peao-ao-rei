// @vitest-environment node
/**
 * On a phone held sideways a dialog is taller than the screen and its panel scrolls. Its choices
 * ("Jogar mesmo assim", "Ver meu resumo", "Fechar") must stay in view anyway: the actions are a
 * sticky footer reaching the panel's bottom edge, and short screens drop the decorative emblem.
 * jsdom has no layout, so this reads the CSS itself (the real thing is checked in a browser at
 * 812 x 375 and 667 x 375).
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const dialog = readFileSync(new URL('./Dialog.css', import.meta.url), 'utf8')
const newGame = readFileSync(new URL('../setup/NewGameDialog.css', import.meta.url), 'utf8')

/** The declarations of the first rule for `selector` in `css` (after `from`, if given). */
function rule(css: string, selector: string, from = 0): string {
  const start = css.indexOf(`${selector} {`, from)
  if (start < 0) throw new Error(`rule not found: ${selector}`)
  return css.slice(start, css.indexOf('}', start))
}

function valueOf(block: string, property: string): string | undefined {
  return block.match(new RegExp(`(?:^|[\\s;{])${property}:\\s*([^;]+);`))?.[1].trim()
}

describe('Dialog styles', () => {
  it('keeps the actions at the bottom edge of a scrolling panel', () => {
    const actions = rule(dialog, '.dialog-actions')
    expect(valueOf(actions, 'position')).toBe('sticky')
    // Sticky offsets keep clear of the panel's padding: undoing it puts the footer on the edge.
    expect(valueOf(actions, 'bottom')).toBe('calc(-1 * var(--dialog-pad-bottom))')
    expect(valueOf(rule(dialog, '.dialog'), 'padding')).toMatch(/var\(--dialog-pad-bottom\)$/)
    // Its own glass, so the content scrolling under it does not show through the buttons.
    expect(valueOf(actions, 'background')).toBe('var(--glass-bg-strong)')
  })

  it('hides the decorative emblem on short screens', () => {
    const short = dialog.indexOf('@media (max-height: 30rem)')
    expect(short).toBeGreaterThan(-1)
    expect(valueOf(rule(dialog, '.dialog-media', short), 'display')).toBe('none')
  })

  it('leaves the new game dialog with a plain row (only its options scroll)', () => {
    const actions = rule(newGame, '.new-game-dialog .dialog-actions')
    expect(valueOf(actions, 'position')).toBe('static')
    expect(valueOf(actions, 'animation')).toBe('none')
  })
})
