/**
 * Colors of the confetti: gold, ivory, the guide color, green and wine, always read from the
 * design tokens (no loose colors in components).
 */

export const CONFETTI_COLOR_TOKENS = [
  '--color-gold',
  '--color-square-light',
  '--color-guide',
  '--color-success',
  '--color-wine',
] as const

/** The tokens' current values (the active theme's); tokens that are not set are left out. */
export function readConfettiColors(): string[] {
  const styles = getComputedStyle(document.documentElement)
  return CONFETTI_COLOR_TOKENS.map((token) => styles.getPropertyValue(token).trim()).filter(Boolean)
}
