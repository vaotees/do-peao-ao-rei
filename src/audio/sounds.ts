/**
 * Subtle sounds synthesized with the Web Audio API (no audio files). Browsers only let audio
 * start from a user gesture (a tap, a click, a key), so the app calls `unlock()` on every
 * gesture (useSoundPreference.ts): the AudioContext is created there, and only there, or
 * resumed when the browser suspended it, before the first sound needs it. Before the first
 * gesture nothing plays, and a sound that could only start late (audio suspended and no gesture
 * to wake it now) is dropped: it would otherwise wait on the frozen audio clock and play on some
 * later, unrelated tap.
 *
 * Every sound can be silenced on its own (`play` returns how), and muting drops whatever is
 * scheduled or still playing, so nothing old comes back when the sound is switched on again.
 * Muting is a user preference; while muted, no AudioContext is ever created.
 */
export type SoundName = 'move' | 'capture' | 'check' | 'castle' | 'promote' | 'win' | 'end' | 'warning'

/** Silences one sound: before it starts, or while it plays (a short fade, never a click). */
export type StopSound = () => void

const NO_SOUND: StopSound = () => {}

type AudioContextCtor = typeof AudioContext

function audioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor }
  return w.AudioContext ?? w.webkitAudioContext ?? null
}

interface Tone {
  /** Start offset (s). */
  at: number
  frequency: number
  /** Optional glide target frequency. */
  to?: number
  duration: number
  type: OscillatorType
  gain: number
}

const MASTER_GAIN = 0.22
/** How fast a stopped sound fades out (time constant, seconds). */
const STOP_FADE_S = 0.012

/**
 * Whether a gesture is still active now (the browser's transient user activation), so a
 * suspended AudioContext may start. Unknown in older browsers: assume it may.
 */
function gestureActive(): boolean {
  if (typeof navigator === 'undefined') return true
  const activation = (navigator as { userActivation?: UserActivation }).userActivation
  return activation ? activation.isActive : true
}

const RECIPES: Record<SoundName, { tones: Tone[]; noise?: { at: number; duration: number; gain: number; filter: number } }> = {
  // A soft wooden "tock".
  move: {
    tones: [{ at: 0, frequency: 520, to: 360, duration: 0.09, type: 'triangle', gain: 0.55 }],
    noise: { at: 0, duration: 0.03, gain: 0.25, filter: 1800 },
  },
  // Two pieces touching: a slightly brighter double knock.
  capture: {
    tones: [
      { at: 0, frequency: 440, to: 300, duration: 0.1, type: 'triangle', gain: 0.55 },
      { at: 0.045, frequency: 620, to: 420, duration: 0.1, type: 'triangle', gain: 0.4 },
    ],
    noise: { at: 0, duration: 0.05, gain: 0.35, filter: 2600 },
  },
  // A gentle two-note alert, never harsh.
  check: {
    tones: [
      { at: 0, frequency: 660, duration: 0.16, type: 'sine', gain: 0.45 },
      { at: 0.12, frequency: 880, duration: 0.22, type: 'sine', gain: 0.4 },
    ],
  },
  castle: {
    tones: [
      { at: 0, frequency: 500, to: 360, duration: 0.08, type: 'triangle', gain: 0.5 },
      { at: 0.09, frequency: 500, to: 360, duration: 0.08, type: 'triangle', gain: 0.45 },
    ],
  },
  promote: {
    tones: [
      { at: 0, frequency: 523.25, duration: 0.12, type: 'sine', gain: 0.4 },
      { at: 0.08, frequency: 659.25, duration: 0.12, type: 'sine', gain: 0.4 },
      { at: 0.16, frequency: 783.99, duration: 0.2, type: 'sine', gain: 0.4 },
    ],
  },
  // Victory: a short rising arpeggio.
  win: {
    tones: [
      { at: 0, frequency: 523.25, duration: 0.18, type: 'sine', gain: 0.4 },
      { at: 0.12, frequency: 659.25, duration: 0.18, type: 'sine', gain: 0.4 },
      { at: 0.24, frequency: 783.99, duration: 0.18, type: 'sine', gain: 0.4 },
      { at: 0.36, frequency: 1046.5, duration: 0.42, type: 'sine', gain: 0.38 },
    ],
  },
  // Any other ending (loss or draw): calm and neutral.
  end: {
    tones: [
      { at: 0, frequency: 523.25, duration: 0.22, type: 'sine', gain: 0.35 },
      { at: 0.16, frequency: 392, duration: 0.4, type: 'sine', gain: 0.32 },
    ],
  },
  // The mentor's warning: low and soft.
  warning: {
    tones: [{ at: 0, frequency: 330, to: 294, duration: 0.24, type: 'sine', gain: 0.45 }],
  },
}

export class SoundPlayer {
  private context: AudioContext | null = null
  /** Every sound goes through it; muting drops it (and what is in flight with it). */
  private master: GainNode | null = null
  private noiseBuffer: AudioBuffer | null = null
  private muted: boolean

  constructor(muted = false) {
    this.muted = muted
  }

  setMuted(muted: boolean): void {
    if (muted === this.muted) return
    this.muted = muted
    if (muted) {
      // suspend() alone would only freeze what is scheduled or still playing (a fanfare due in
      // a moment, for instance), and resume() would play it later: cut it off for good. The
      // next sound gets a new master.
      this.master?.disconnect()
      this.master = null
      void this.context?.suspend().catch(() => {})
    } else {
      void this.context?.resume().catch(() => {})
    }
  }

  isMuted(): boolean {
    return this.muted
  }

  /**
   * Call from a user gesture: creates the AudioContext, or resumes it when the browser suspended
   * it (autoplay rules, a phone call, the tab in the background). Cheap when it already runs.
   */
  unlock(): void {
    if (this.muted) return
    const ctx = this.ensureContext()
    if (!ctx || ctx.state === 'running') return
    void ctx.resume().catch(() => {})
    // Older Safari only unlocks once a sound starts inside the gesture: one silent sample.
    try {
      const source = ctx.createBufferSource()
      source.buffer = ctx.createBuffer(1, 1, ctx.sampleRate)
      source.connect(ctx.destination)
      source.start()
    } catch {
      // Nothing to unlock with: the next gesture tries again.
    }
  }

  /**
   * Plays a sound now, or `delaySeconds` later on the audio clock (to follow another one), and
   * returns how to silence it. Nothing plays before a gesture created the AudioContext
   * (`unlock`), nor when the browser suspended audio and no gesture is active to wake it: the
   * sound would only come late, on some unrelated tap.
   */
  play(name: SoundName, delaySeconds = 0): StopSound {
    const ctx = this.context
    if (this.muted || !ctx) return NO_SOUND
    if (ctx.state !== 'running') {
      // Starting up inside a gesture takes a moment: the sound waits on the audio clock for it.
      if (!gestureActive()) return NO_SOUND
      void ctx.resume().catch(() => {})
    }
    const out = this.output(ctx)
    if (!out) return NO_SOUND
    // One voice per sound, so it can be silenced on its own.
    const voice = ctx.createGain()
    voice.connect(out)
    const start = ctx.currentTime + 0.005 + Math.max(0, delaySeconds)
    const recipe = RECIPES[name]
    for (const tone of recipe.tones) this.playTone(ctx, voice, start, tone)
    if (recipe.noise) this.playNoise(ctx, voice, start, recipe.noise)
    let stopped = false
    return () => {
      if (stopped) return
      stopped = true
      voice.gain.setTargetAtTime(0, ctx.currentTime, STOP_FADE_S)
    }
  }

  /** Created by `unlock()` only, inside a gesture, as browsers want. */
  private ensureContext(): AudioContext | null {
    if (this.context) return this.context
    const Ctor = audioContextCtor()
    if (!Ctor) return null
    try {
      this.context = new Ctor()
    } catch {
      this.context = null
    }
    return this.context
  }

  /** The master volume every sound goes through, made again after a mute dropped it. */
  private output(ctx: AudioContext): GainNode | null {
    if (this.master) return this.master
    try {
      const master = ctx.createGain()
      master.gain.value = MASTER_GAIN
      master.connect(ctx.destination)
      this.master = master
    } catch {
      this.master = null
    }
    return this.master
  }

  private playTone(ctx: AudioContext, out: AudioNode, start: number, tone: Tone): void {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    const t0 = start + tone.at
    const t1 = t0 + tone.duration
    osc.type = tone.type
    osc.frequency.setValueAtTime(tone.frequency, t0)
    if (tone.to) osc.frequency.exponentialRampToValueAtTime(tone.to, t1)
    gain.gain.setValueAtTime(0.0001, t0)
    gain.gain.exponentialRampToValueAtTime(tone.gain, t0 + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.0001, t1)
    osc.connect(gain).connect(out)
    osc.start(t0)
    osc.stop(t1 + 0.02)
  }

  private playNoise(ctx: AudioContext, out: AudioNode, start: number, noise: { at: number; duration: number; gain: number; filter: number }): void {
    if (!this.noiseBuffer) {
      const length = Math.floor(ctx.sampleRate * 0.1)
      this.noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate)
      const data = this.noiseBuffer.getChannelData(0)
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
    }
    const source = ctx.createBufferSource()
    source.buffer = this.noiseBuffer
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = noise.filter
    const gain = ctx.createGain()
    const t0 = start + noise.at
    gain.gain.setValueAtTime(noise.gain, t0)
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + noise.duration)
    source.connect(filter).connect(gain).connect(out)
    source.start(t0)
    source.stop(t0 + noise.duration + 0.02)
  }
}

/** Which sound a played move should make (check wins over capture, capture over a plain move). */
export function soundForMove(move: { captured?: unknown; castle?: unknown; promotion?: unknown; check: boolean }): SoundName {
  if (move.check) return 'check'
  if (move.promotion) return 'promote'
  if (move.captured) return 'capture'
  if (move.castle) return 'castle'
  return 'move'
}

/** The app-wide player (muted state is synced from the preferences). */
export const sounds = new SoundPlayer()
