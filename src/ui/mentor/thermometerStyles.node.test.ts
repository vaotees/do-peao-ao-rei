// @vitest-environment node
/**
 * The thermometer's outline must show the whole bar in both themes (WCAG 1.4.11: 3:1 for the
 * parts of a graphic needed to read it). One share is close to the page's color in each theme
 * (White's ivory in Claro, Black's graphite in Noite), so the outline is what shows the bar's
 * full length. jsdom cannot render colors, so this reads the CSS itself.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const tokens = readFileSync(new URL('../../styles/tokens.css', import.meta.url), 'utf8')
const thermometer = readFileSync(new URL('./Thermometer.css', import.meta.url), 'utf8')

/** The custom properties of one block of tokens.css (`:root` or `[data-theme='light']`). */
function themeBlock(selector: string): string {
  const start = tokens.indexOf(`${selector} {`)
  if (start < 0) throw new Error(`theme not found: ${selector}`)
  return tokens.slice(start, tokens.indexOf('\n}', start))
}

function valueOf(css: string, property: string): string {
  const match = css.match(new RegExp(`${property}:\\s*([^;]+);`))
  if (!match) throw new Error(`${property} not found`)
  return match[1].trim()
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const [r, g, b] = channels.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('Thermometer styles', () => {
  it.each([
    ['Noite', ':root'],
    ['Claro', "[data-theme='light']"],
  ])('outlines the bar at 3:1 or more against the page (%s)', (_, selector) => {
    const edge = valueOf(thermometer, '--thermo-edge')
    // A plain theme color (no transparency mixed in), so its contrast does not depend on what is behind.
    const token = edge.match(/^var\((--[\w-]+)\)$/)?.[1]
    expect(token).toBeDefined()
    const theme = themeBlock(selector)
    const root = themeBlock(':root')
    const color = (name: string) => (theme.includes(`${name}:`) ? valueOf(theme, name) : valueOf(root, name))
    expect(contrast(color(token!), color('--color-bg'))).toBeGreaterThanOrEqual(3)
    expect(contrast(color(token!), color('--color-bg-raised'))).toBeGreaterThanOrEqual(3)
  })
})
