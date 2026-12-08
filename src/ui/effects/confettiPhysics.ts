/**
 * Confetti physics, kept free of the DOM so it can be tested on its own.
 *
 * One burst: two "cannons" at the lower corners of the screen throw paper pieces up and toward
 * the middle; air drag slows them down, gravity brings them back, and each piece flutters
 * (it flips around its own axis and sways a little). Speeds scale with the screen height, so the
 * burst looks the same on a phone and on a desktop. Units: CSS pixels and seconds.
 */

export type ConfettiShape = 'ribbon' | 'square' | 'dot'

export interface ConfettiParticle {
  x: number
  y: number
  vx: number
  vy: number
  /** Width of the piece; ribbons are taller than wide. */
  size: number
  shape: ConfettiShape
  color: string
  rotation: number
  /** Rotation speed, radians per second. */
  spin: number
  /** Phase of the flip around the piece's own axis (drawn as a vertical squash). */
  flip: number
  flipSpeed: number
}

export interface BurstOptions {
  width: number
  height: number
  count: number
  colors: readonly string[]
  /** Random source in [0, 1) (tests pass a seeded one). */
  random?: () => number
}

/** Whole burst, fade-out included. After this the canvas is removed. */
export const BURST_DURATION_MS = 3200
/** The pieces fade out during the last part of the burst. */
export const BURST_FADE_MS = 700

/** Air drag (per second): pieces slow down fast, like paper. */
const DRAG = 2.3
/** Gravity in screen heights per second squared. */
const GRAVITY = 1.15
/** Sideways sway of a fluttering piece, in screen heights per second. */
const SWAY = 0.06

const between = (random: () => number, min: number, max: number) => min + (max - min) * random()

/** The pieces of one burst, at their launch positions. */
export function createBurst({ width, height, count, colors, random = Math.random }: BurstOptions): ConfettiParticle[] {
  const particles: ConfettiParticle[] = []
  const base = Math.min(width, height)
  for (let i = 0; i < count; i++) {
    // Alternate the cannons: even pieces from the left corner, odd ones from the right.
    const fromLeft = i % 2 === 0
    const x = fromLeft ? between(random, -0.02, 0.06) * width : between(random, 0.94, 1.02) * width
    const y = height * between(random, 0.98, 1.04)
    // Aim up and inward: 50 to 80 degrees above the horizon.
    const angle = (between(random, 50, 80) * Math.PI) / 180
    const speed = height * between(random, 1.45, 2.35)
    const vx = Math.cos(angle) * speed * (fromLeft ? 1 : -1)
    const vy = -Math.sin(angle) * speed
    const roll = random()
    const shape: ConfettiShape = roll < 0.55 ? 'ribbon' : roll < 0.85 ? 'square' : 'dot'
    particles.push({
      x,
      y,
      vx,
      vy,
      size: Math.max(5, base * between(random, 0.011, 0.019)),
      shape,
      color: colors.length > 0 ? colors[Math.floor(random() * colors.length) % colors.length] : '',
      rotation: between(random, 0, Math.PI * 2),
      spin: between(random, -7, 7),
      flip: between(random, 0, Math.PI * 2),
      flipSpeed: between(random, 6, 13),
    })
  }
  return particles
}

/** Advances every piece by `dt` seconds (in place). */
export function stepParticles(particles: ConfettiParticle[], dt: number, height: number): void {
  const drag = Math.exp(-DRAG * dt)
  const gravity = GRAVITY * height
  const sway = SWAY * height
  for (const p of particles) {
    p.vx *= drag
    p.vy = p.vy * drag + gravity * dt
    p.x += (p.vx + Math.sin(p.flip) * sway) * dt
    p.y += p.vy * dt
    p.rotation += p.spin * dt
    p.flip += p.flipSpeed * dt
  }
}

/**
 * The screen changed size mid-burst (a phone turned, a window resized): every piece keeps its
 * place and its course in proportion to the new screen (in place).
 */
export function rescaleParticles(particles: ConfettiParticle[], scaleX: number, scaleY: number): void {
  for (const p of particles) {
    p.x *= scaleX
    p.vx *= scaleX
    p.y *= scaleY
    p.vy *= scaleY
  }
}

/** Opacity of the whole burst `elapsedMs` after it started (1, then a fade to 0 at the end). */
export function burstOpacity(elapsedMs: number): number {
  const fadeStart = BURST_DURATION_MS - BURST_FADE_MS
  if (elapsedMs <= fadeStart) return 1
  return Math.max(0, 1 - (elapsedMs - fadeStart) / BURST_FADE_MS)
}

/** True once every piece has fallen below the bottom edge (the burst can end early). */
export function allFallen(particles: readonly ConfettiParticle[], height: number): boolean {
  return particles.every((p) => p.vy > 0 && p.y - p.size * 2 > height)
}
