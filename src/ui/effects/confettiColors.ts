/**
 * Colors of the confetti: the four colors of the Urbiverso logo plus the gold of a won piece,
 * always read from the design tokens (no loose colors in components).
 */

export const CONFETTI_COLOR_TOKENS = [
  '--color-brand-azul',
  '--color-brand-verde',
  '--color-brand-laranja',
  '--color-brand-magenta',
  '--color-gold',
] as const

/** The tokens' current values (the active theme's); tokens that are not set are left out. */
export function readConfettiColors(): string[] {
  const styles = getComputedStyle(document.documentElement)
  return CONFETTI_COLOR_TOKENS.map((token) => styles.getPropertyValue(token).trim()).filter(Boolean)
}
