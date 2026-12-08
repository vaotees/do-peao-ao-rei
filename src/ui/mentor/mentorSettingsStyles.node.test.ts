// @vitest-environment node
/**
 * "Personalizar" in the desktop settings dialog must fit a laptop screen: in a panel as wide as
 * that dialog's, the six switches go two by two (three rows instead of six). jsdom cannot lay
 * out, so this reads the CSS itself (the real dialog is checked in a browser at 960 x 700 up to
 * 1440 x 900).
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const panel = readFileSync(new URL('./MentorSettingsPanel.css', import.meta.url), 'utf8')
const sheet = readFileSync(new URL('./MentorSettingsSheet.css', import.meta.url), 'utf8')
const dialog = readFileSync(new URL('../components/Dialog.css', import.meta.url), 'utf8')
const tokens = readFileSync(new URL('../../styles/tokens.css', import.meta.url), 'utf8')

const REM = 16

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

const rem = (value: string) => parseFloat(value.match(/([\d.]+)rem/)![1])

describe('Mentor settings styles', () => {
  it('lays the switches two by two in a panel as wide as the desktop dialog', () => {
    const wide = panel.match(/@container \(min-width: ([\d.]+)rem\) \{\s*\.mentor-features \{/)
    expect(wide).not.toBeNull()
    const minWidth = parseFloat(wide![1])
    expect(valueOf(rule(panel, '.mentor-features', wide!.index), 'grid-template-columns')).toBe('1fr 1fr')

    // The dialog's panel: its width minus its side padding (a spacing token, in rem).
    const width = rem(valueOf(rule(sheet, '.dialog.mentor-settings-dialog'), 'width'))
    const padX = valueOf(rule(dialog, '.dialog'), '--dialog-pad-x').match(/var\((--[\w-]+)\)/)![1]
    const inner = width - 2 * rem(valueOf(tokens.slice(tokens.indexOf(`${padX}:`)), padX))
    expect(inner).toBeGreaterThanOrEqual(minWidth)
    // A phone's sheet (375 px wide) keeps one column.
    expect(minWidth * REM).toBeGreaterThan(375)
  })
})
