// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { DEFAULT_DEMO_DURATIONS, MAX_SEQUENCE_MS, buildDemoTimeline, readDemoDurations } from './demoTimeline'
import { DEMO_ORDER, PIECE_DEMOS } from './pieceDemos'

const d = DEFAULT_DEMO_DURATIONS

describe('demo timeline', () => {
  it('lights the squares one by one, in the demo order, after a short lead', () => {
    const timeline = buildDemoTimeline(PIECE_DEMOS.k)
    expect(timeline.lights.map((light) => light.square)).toEqual(PIECE_DEMOS.k.targets.map((target) => target.square))
    expect(timeline.lights[0].on).toBe(d.lead)
    timeline.lights.slice(1).forEach((light, index) => {
      expect(light.on - timeline.lights[index].on).toBe(d.step)
    })
  })

  it('keeps the light-up sequence short, however many squares there are', () => {
    const queen = buildDemoTimeline(PIECE_DEMOS.q)
    const span = queen.lights[queen.lights.length - 1].on - queen.lights[0].on
    expect(PIECE_DEMOS.q.targets.length).toBeGreaterThan(MAX_SEQUENCE_MS / d.step)
    expect(span).toBeLessThanOrEqual(MAX_SEQUENCE_MS + 1e-6)
  })

  it('glides the piece to its target and back to where it started', () => {
    const king = buildDemoTimeline(PIECE_DEMOS.k)
    // d4 to e5: one square right, one up (rows grow downward).
    expect(king.moves.map(({ dx, dy }) => [dx, dy])).toEqual([
      [0, 0],
      [1, -1],
      [1, -1],
      [0, 0],
    ])
    expect(king.lifts).toHaveLength(2)
  })

  it('jumps the Knight through the corner of its L, both ways', () => {
    const knight = buildDemoTimeline(PIECE_DEMOS.n)
    expect(knight.moves.map(({ dx, dy }) => [dx, dy])).toEqual([
      // d4 → d6 → e6, a pause, and back e6 → d6 → d4.
      [0, 0],
      [0, -2],
      [1, -2],
      [1, -2],
      [0, -2],
      [0, 0],
      // d4 → b4 → b3, a pause, and back.
      [0, 0],
      [-2, 0],
      [-2, 1],
      [-2, 1],
      [-2, 0],
      [0, 0],
    ])
  })

  it('never glides the Pawn backward: it fades out on the target and reappears on its square', () => {
    const pawn = buildDemoTimeline(PIECE_DEMOS.p)
    // The keys the mini-board animates, from the start of the cycle to its end.
    const keys = [{ at: 0, dx: 0, dy: 0 }, ...pawn.moves, { at: pawn.cycle, dx: 0, dy: 0 }]
    keys.slice(1).forEach((key, index) => {
      const before = keys[index]
      // A glide (time passes) never goes down the board; going home is an unseen jump.
      if (key.at > before.at) expect(key.dy, `glide ending at ${key.at}`).toBeLessThanOrEqual(before.dy)
      else expect(pawn.resets.map((reset) => reset.back), `jump at ${key.at}`).toContain(key.at)
    })
    // Lifted only on the way to e4 and to f3, never on the way home.
    const placeAt = (ms: number) => pawn.moves.filter((move) => move.at === ms).map(({ dx, dy }) => [dx, dy])
    expect(pawn.lifts.map((lift) => placeAt(lift.to))).toEqual([[[0, -2]], [[1, -1]]])
    // Each way home: fully faded out on the target, a jump to e2, faded in there.
    expect(pawn.resets).toHaveLength(2)
    for (const reset of pawn.resets) {
      expect(reset.back - reset.out).toBe(pawn.popIn)
      expect(placeAt(reset.back).at(-1)).toEqual([0, 0])
    }
    // The other pieces glide back: going back is a move for them too.
    for (const type of DEMO_ORDER.filter((piece) => piece !== 'p')) {
      expect(buildDemoTimeline(PIECE_DEMOS[type]).resets, type).toEqual([])
    }
  })

  it('makes the captured piece vanish as the Pawn arrives, and come back once the Pawn is gone', () => {
    const pawn = buildDemoTimeline(PIECE_DEMOS.p)
    expect(pawn.captures).toHaveLength(1)
    const [capture] = pawn.captures
    expect(capture.square).toBe('f3')
    const landing = pawn.moves.find(({ dx, dy }) => dx === 1 && dy === -1)
    expect(landing).toBeDefined()
    const arrive = landing?.at ?? Number.NaN
    expect(capture.out).toBeLessThan(arrive)
    expect(capture.out + pawn.popIn).toBeLessThanOrEqual(arrive)
    // The Pawn rests on f3, fades out there, and only then the Knight comes back.
    const reset = pawn.resets[1]
    expect(reset.out).toBeGreaterThan(arrive)
    expect(capture.back).toBeGreaterThanOrEqual(reset.back)
  })

  it('fits every step inside one cycle, in order', () => {
    for (const type of DEMO_ORDER) {
      const timeline = buildDemoTimeline(PIECE_DEMOS[type])
      const times = timeline.moves.map((move) => move.at)
      expect([...times].sort((a, b) => a - b), type).toEqual(times)
      expect(times[0], type).toBeGreaterThan(timeline.lights[timeline.lights.length - 1].on)
      expect(times[times.length - 1], type).toBeLessThanOrEqual(timeline.lightsOff)
      expect(timeline.cycle, type).toBe(timeline.lightsOff + d.fade + d.rest)
      for (const lift of timeline.lifts) expect(lift.to, type).toBeGreaterThan(lift.from)
      // Lifted there, and back too when it glides back.
      const liftsPerTrip = PIECE_DEMOS[type].movesBack ? 2 : 1
      expect(timeline.lifts, type).toHaveLength(PIECE_DEMOS[type].trips.length * liftsPerTrip)
      for (const reset of timeline.resets) expect(reset.back + timeline.popIn, type).toBeLessThanOrEqual(timeline.lightsOff)
    }
  })

  it('reads its durations from the motion tokens, with safe defaults', () => {
    // No DOM here: the fallbacks are the token defaults.
    expect(readDemoDurations()).toEqual(DEFAULT_DEMO_DURATIONS)
  })
})
