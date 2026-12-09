// @vitest-environment node
/**
 * Radii and shadows come only from the design tokens (CLAUDE.md), so their sizes live in
 * tokens.css alone. jsdom computes no styles, so this reads the CSS itself:
 * - no other CSS file writes a size of its own in a border-radius, a box-shadow, a text-shadow or
 *   a drop-shadow(), nor in a custom property that stands for a whole one of them
 *   (`--chip-shadow` in `box-shadow: var(--chip-shadow)` or in `filter:
 *   drop-shadow(var(--chip-shadow))`). Written as is: 0, and 50% in a radius
 *   (a circle). The percentages that mix a color are not sizes, and a size the layout owns (a
 *   bezel, a stroke) may enter through its own custom property, as in
 *   `calc(var(--board-radius) - var(--board-bezel))`;
 * - the lights of tokens.css are shapes without a color (`--shadow-glow-xs: 0 0 6px`), so each use
 *   paints one: `var(--shadow-glow-xs) var(--glow-hint)`, never `var(--shadow-glow-xs)` alone.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

type Sheet = [file: string, css: string]

interface Declaration {
  where: string
  property: string
  value: string
}

const SRC = new URL('../', import.meta.url)
const TOKENS = 'styles/tokens.css'

const read = (file: string): Sheet => [file, readFileSync(new URL(file, SRC), 'utf8')]

/** Every CSS file under src/ but the tokens. */
const sheets = readdirSync(SRC, { encoding: 'utf8', recursive: true })
  .map((path) => path.replaceAll('\\', '/'))
  .filter((path) => path.endsWith('.css') && path !== TOKENS)
  .map(read)

/** `property: value` at the start of a line or after `{` or `;` (never a selector's `:hover {`). */
const DECLARATION = /(?<=(?:^|[{;])\s*)(--[\w-]+|-?[a-z][a-z-]*)\s*:\s*([^;{}]+)(?=[;}])/gm

/** Every declaration of a style sheet: in rules, media queries and keyframes alike. */
function declarations([file, css]: Sheet): Declaration[] {
  // Comments blanked out, line breaks kept, so the line numbers match the file.
  const text = css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '))
  return [...text.matchAll(DECLARATION)].map((match) => ({
    where: `${file}:${text.slice(0, match.index).split('\n').length}`,
    property: match[1],
    value: match[2].replace(/\s+/g, ' ').trim(),
  }))
}

/** Splits at `separator` outside parentheses: the layers of a shadow, the parts of a layer. */
function split(value: string, separator: RegExp): string[] {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < value.length; i++) {
    if (value[i] === '(') depth++
    else if (value[i] === ')') depth--
    else if (depth === 0 && separator.test(value[i])) {
      parts.push(value.slice(start, i))
      start = i + 1
    }
  }
  parts.push(value.slice(start))
  return parts.map((part) => part.trim()).filter(Boolean)
}

/** The arguments of each call to `name()` in a value: `drop-shadow(0 0 6px red)` gives `0 0 6px red`. */
function calls(value: string, name: string): string[] {
  const found: string[] = []
  for (let start = value.indexOf(`${name}(`); start >= 0; start = value.indexOf(`${name}(`, start + 1)) {
    const open = start + name.length
    let depth = 0
    let end = open
    for (; end < value.length; end++) {
      if (value[end] === '(') depth++
      else if (value[end] === ')' && --depth === 0) break
    }
    found.push(value.slice(open + 1, end))
  }
  return found
}

/** The value with each color replaced by a word: the percentages of color-mix() are not sizes. */
function withoutColors(value: string): string {
  let out = value.replace(/#[\da-f]{3,8}\b/gi, 'color')
  for (const name of ['color-mix', 'rgba', 'rgb', 'hsla', 'hsl', 'oklch', 'oklab']) {
    for (const args of calls(out, name)) out = out.replace(`${name}(${args})`, 'color')
  }
  return out
}

const NUMBER = /^-?(?:\d*\.)?\d+(?:[a-z]+|%)?$/i

/** Sizes written as numbers (`6px`, `-10px`, `1.8cqi`, `50%`); zero is no size. */
function literalSizes(value: string): string[] {
  return [...withoutColors(value).matchAll(/(?<![\w.-])-?(?:\d*\.)?\d+(?:[a-z]+|%)/gi)]
    .map(([size]) => size)
    .filter((size) => parseFloat(size) !== 0)
}

type Kind = 'radius' | 'shadow'

function propertyKind(property: string): Kind | undefined {
  if (property.startsWith('--')) return undefined
  if (property.endsWith('-radius')) return 'radius'
  if (/^(?:-\w+-)?(?:box|text)-shadow$/.test(property)) return 'shadow'
  return undefined
}

/** The parts a value is made of: a shadow's layers, or a radius's corners. */
const partsOf = (kind: Kind, value: string) => (kind === 'shadow' ? split(value, /,/) : split(value, /[\s/]/))

/** Finds the literal sizes and the unpainted lights in some style sheets, given the tokens. */
function audit(styles: Sheet[], tokens: Sheet) {
  const all = styles.flatMap(declarations)

  // A custom property used whole as a shadow's layer, a radius or the argument of a drop-shadow()
  // holds a shadow or a radius too.
  const custom = new Map<string, Kind>()
  const kindOf = (declaration: Declaration) => propertyKind(declaration.property) ?? custom.get(declaration.property)
  for (let grew = true; grew; ) {
    grew = false
    for (const declaration of all) {
      const kind = kindOf(declaration)
      const parts: [part: string, kind: Kind][] = [
        ...(kind ? partsOf(kind, declaration.value).map((part): [string, Kind] => [part, kind]) : []),
        ...calls(declaration.value, 'drop-shadow').map((args): [string, Kind] => [args.trim(), 'shadow']),
      ]
      for (const [part, partKind] of parts) {
        const name = part.match(/^var\((--[\w-]+)\s*(?:,.*)?\)$/)?.[1]
        if (name && !custom.has(name)) {
          custom.set(name, partKind)
          grew = true
        }
      }
    }
  }

  // The lights: tokens made of sizes only, with no color (`0 0 0 max(1px, 0.2cqi)`).
  const lights = new Set(
    declarations(tokens)
      .filter(({ value }) =>
        value
          .replace(/\b(?:max|min|clamp|calc)\(|[(),]/g, ' ')
          .split(/\s+/)
          .filter(Boolean)
          .every((part) => NUMBER.test(part)),
      )
      .map(({ property }) => property),
  )
  const isLight = (part: string) => lights.has(part.match(/^var\((--[\w-]+)\)$/)?.[1] ?? '')

  const sizes: string[] = []
  const unpainted: string[] = []
  for (const declaration of all) {
    const { where, property, value } = declaration
    const kind = kindOf(declaration)
    const shadows = calls(value, 'drop-shadow')
    const written = [...(kind ? literalSizes(value) : []), ...shadows.flatMap(literalSizes)].filter(
      (size) => !(kind === 'radius' && size === '50%'),
    )
    if (written.length > 0) sizes.push(`${where} ${property}: ${written.join(', ')}`)

    for (const layer of [...(kind === 'shadow' ? partsOf(kind, value) : []), ...shadows]) {
      const parts = split(layer, /\s/)
      const painted = parts.some((part) => part !== 'inset' && !NUMBER.test(part) && !isLight(part))
      if (parts.some(isLight) && !painted) unpainted.push(`${where} ${property}: ${layer}`)
    }
  }
  return { sizes, unpainted }
}

describe('Radii and shadows come from the tokens', () => {
  it('finds the sizes a style sheet writes itself, and the lights it leaves without a color', () => {
    const sample: Sheet = [
      'sample.css',
      [
        '.a { border-radius: 3px; box-shadow: 0 0 6px var(--glow-hint); }',
        '.b { --b-glow: 0 0 10px var(--glow-hint); box-shadow: var(--b-glow), var(--shadow-sm); }',
        '.c { filter: drop-shadow(0 2px 1px var(--glow-hint)); }',
        '/* 4px */ .d { border-radius: 50% 0; box-shadow: 0 0 0 0 var(--x), inset var(--shadow-ring) #fff; }',
        '.e { --e-w: 2px; width: 12px; border-radius: calc(var(--e-w) / 2) var(--radius-sm); }',
        '.f { box-shadow: var(--shadow-ring) color-mix(in srgb, var(--x) 55%, transparent), inset var(--shadow-ring); }',
        '.g { --g-glow: 0 0 30px var(--glow-hint); filter: drop-shadow(var(--g-glow)); }',
      ].join('\n'),
    ]
    const tokens: Sheet = ['tokens.css', ':root { --shadow-ring: 0 0 0 max(1px, 0.2cqi); --radius-sm: 8px; }']
    expect(audit([sample], tokens)).toEqual({
      sizes: [
        'sample.css:1 border-radius: 3px',
        'sample.css:1 box-shadow: 6px',
        'sample.css:2 --b-glow: 10px',
        'sample.css:3 filter: 2px, 1px',
        'sample.css:7 --g-glow: 30px',
      ],
      unpainted: ['sample.css:6 box-shadow: inset var(--shadow-ring)'],
    })
  })

  it('no component writes a size of its own in a radius or a shadow', () => {
    expect(audit(sheets, read(TOKENS)).sizes).toEqual([])
  })

  it('every light from the tokens is painted in a color', () => {
    expect(audit(sheets, read(TOKENS)).unpainted).toEqual([])
  })

  it('reads every style sheet of the app', () => {
    expect(sheets.map(([file]) => file)).toEqual(expect.arrayContaining(['styles/global.css', 'ui/board/BoardView.css']))
    expect(sheets.length).toBeGreaterThan(30)
  })
})
