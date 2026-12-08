// @vitest-environment node
/**
 * The setup page (SetupScreen.css) starts at the same height whatever its step shows. Centered on
 * its own content (margin: auto), it moved each time a choice changed the step's height ("Amigo"
 * shortens step 1, "Personalizar" lengthens step 2), and the cards under the pointer with it.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync(new URL('./SetupScreen.css', import.meta.url), 'utf8')

/** Every block of this selector, in the file's order (media queries included). */
function blocks(selector: string): string[] {
  const found: string[] = []
  for (let start = css.indexOf(`${selector} {`); start >= 0; start = css.indexOf(`${selector} {`, start + 1)) {
    found.push(css.slice(start, css.indexOf('}', start)))
  }
  return found
}

function valueOf(block: string, property: string): string | null {
  const match = block.match(new RegExp(`(?:^|[\\s;{])${property}:\\s*([^;]+);`))
  return match ? match[1].trim() : null
}

describe('Setup page styles', () => {
  it('starts the page at a height that does not depend on what the step shows', () => {
    const [base] = blocks('.setup-screen-page')
    expect(valueOf(base, 'margin-inline')).toBe('auto')
    // The tallest step 1 centered in the screen under the top bar, or the top when it does not fit.
    expect(valueOf(base, 'margin-block')).toBe(
      'max(0px, (100dvh - var(--app-header-h) - env(safe-area-inset-top) - var(--setup-step-one)) / 2) 0',
    )
  })

  it('never centers the page on its content, on any size', () => {
    const page = blocks('.setup-screen-page')
    expect(page.length).toBeGreaterThan(2)
    for (const block of page) {
      // Only "0 auto" (phones: the page fills the screen) or no margin at all.
      expect([null, '0 auto']).toContain(valueOf(block, 'margin'))
      for (const side of ['margin-block', 'margin-top', 'margin-bottom', 'margin-block-start', 'margin-block-end']) {
        expect(valueOf(block, side) ?? '').not.toContain('auto')
      }
    }
  })

  it('knows the height of the tallest step 1 on each layout, in rem (it grows with the text)', () => {
    const heights = blocks('.setup-screen-page')
      .map((block) => valueOf(block, '--setup-step-one'))
      .filter((value) => value !== null)
    expect(heights).toEqual(['50rem', '47rem', '44rem'])
  })
})
