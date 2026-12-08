// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  BURST_DURATION_MS,
  BURST_FADE_MS,
  allFallen,
  burstOpacity,
  createBurst,
  rescaleParticles,
  stepParticles,
  type ConfettiParticle,
} from './confettiPhysics'

/** Small deterministic random source (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const WIDTH = 375
const HEIGHT = 812
const COLORS = ['#2AA9E0', '#13A98D', '#F7A111', '#9A2B79']

function burst(count = 140, seed = 7): ConfettiParticle[] {
  return createBurst({ width: WIDTH, height: HEIGHT, count, colors: COLORS, random: seeded(seed) })
}

/** Runs the burst at 60 frames per second; returns the highest point reached (smallest y). */
function run(particles: ConfettiParticle[], ms: number): number {
  let top = Infinity
  for (let t = 0; t < ms; t += 1000 / 60) {
    stepParticles(particles, 1 / 60, HEIGHT)
    for (const p of particles) top = Math.min(top, p.y)
  }
  return top
}

describe('confetti physics', () => {
  it('throws the pieces up and inward from the two lower corners', () => {
    const particles = burst()
    expect(particles).toHaveLength(140)
    const left = particles.filter((_, index) => index % 2 === 0)
    const right = particles.filter((_, index) => index % 2 === 1)
    for (const p of left) {
      expect(p.x).toBeLessThan(WIDTH * 0.1)
      expect(p.vx).toBeGreaterThan(0)
    }
    for (const p of right) {
      expect(p.x).toBeGreaterThan(WIDTH * 0.9)
      expect(p.vx).toBeLessThan(0)
    }
    for (const p of particles) {
      expect(p.y).toBeGreaterThan(HEIGHT * 0.95)
      expect(p.vy).toBeLessThan(0)
      expect(p.size).toBeGreaterThanOrEqual(5)
    }
  })

  it('uses only the given colors, and a mix of shapes', () => {
    const particles = burst()
    expect(new Set(particles.map((p) => p.color))).toEqual(new Set(COLORS))
    expect(new Set(particles.map((p) => p.shape))).toEqual(new Set(['ribbon', 'square', 'dot']))
    const colorless = createBurst({ width: WIDTH, height: HEIGHT, count: 3, colors: [], random: seeded(1) })
    expect(colorless.every((p) => p.color === '')).toBe(true)
  })

  it('rises past the middle of the screen without flying off the top, then falls out of sight', () => {
    const particles = burst()
    expect(allFallen(particles, HEIGHT)).toBe(false)
    const top = run(particles, BURST_DURATION_MS)
    expect(top).toBeLessThan(HEIGHT * 0.5)
    expect(top).toBeGreaterThan(0)
    expect(allFallen(particles, HEIGHT)).toBe(true)
  })

  it('looks the same on any screen: the motion scales with its height', () => {
    const small = createBurst({ width: 375, height: 812, count: 20, colors: COLORS, random: seeded(3) })
    const large = createBurst({ width: 375, height: 1624, count: 20, colors: COLORS, random: seeded(3) })
    small.forEach((p, index) => {
      expect(large[index].vy / p.vy).toBeCloseTo(2, 5)
    })
  })

  it('keeps its place when the screen turns mid-burst: positions and speeds follow the new size', () => {
    const particles = burst()
    run(particles, 300)
    const before = particles.map((p) => ({ ...p }))
    rescaleParticles(particles, HEIGHT / WIDTH, WIDTH / HEIGHT)
    particles.forEach((p, index) => {
      const was = before[index]
      expect(p.x / HEIGHT).toBeCloseTo(was.x / WIDTH, 9)
      expect(p.y / WIDTH).toBeCloseTo(was.y / HEIGHT, 9)
      expect(p.vx / HEIGHT).toBeCloseTo(was.vx / WIDTH, 9)
      expect(p.vy / WIDTH).toBeCloseTo(was.vy / HEIGHT, 9)
      expect(p.size).toBe(was.size)
    })
  })

  it('stays fully visible, then fades out at the end', () => {
    const fadeStart = BURST_DURATION_MS - BURST_FADE_MS
    expect(burstOpacity(0)).toBe(1)
    expect(burstOpacity(fadeStart)).toBe(1)
    expect(burstOpacity(fadeStart + BURST_FADE_MS / 2)).toBeCloseTo(0.5, 5)
    expect(burstOpacity(BURST_DURATION_MS)).toBe(0)
    expect(burstOpacity(BURST_DURATION_MS + 1000)).toBe(0)
  })
})
