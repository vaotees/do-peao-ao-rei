import { afterEach, describe, expect, it, vi } from 'vitest'
import { SoundPlayer, soundForMove } from './sounds'

/** An AudioParam stand-in: only a fade to silence (setTargetAtTime to 0) matters here. */
class FakeParam {
  value = 1
  fadedOut = false
  setValueAtTime() {}
  exponentialRampToValueAtTime() {}
  setTargetAtTime(target: number) {
    if (target === 0) this.fadedOut = true
  }
}

/** Any audio node: how it is wired (connect / disconnect) is what decides whether it is heard. */
class FakeNode {
  readonly outputs = new Set<FakeNode>()
  readonly gain = new FakeParam()
  readonly frequency = new FakeParam()
  type = ''
  buffer: unknown = null

  connect(node: FakeNode) {
    this.outputs.add(node)
    return node
  }

  disconnect() {
    this.outputs.clear()
  }

  start(_at?: number) {}
  stop() {}
}

/**
 * A Web Audio stand-in that records what would be heard: the oscillators started (each with its
 * start time), how every node is wired, and the context's state.
 */
class FakeAudioContext {
  static created = 0
  static started: number[] = []
  static oscillators: FakeNode[] = []
  static last: FakeAudioContext | null = null
  state: AudioContextState = 'suspended'
  currentTime = 10
  sampleRate = 44_100
  destination = new FakeNode()
  resume = vi.fn(() => {
    this.state = 'running'
    return Promise.resolve()
  })
  suspend = vi.fn(() => {
    this.state = 'suspended'
    return Promise.resolve()
  })

  constructor() {
    FakeAudioContext.created++
    FakeAudioContext.last = this
  }

  createGain() {
    return new FakeNode()
  }

  createOscillator() {
    const osc = new FakeNode()
    osc.start = (at: number) => {
      FakeAudioContext.started.push(at)
      FakeAudioContext.oscillators.push(osc)
    }
    return osc
  }

  createBuffer(_channels: number, length: number) {
    return { getChannelData: () => new Float32Array(length) }
  }

  createBufferSource() {
    return new FakeNode()
  }

  createBiquadFilter() {
    return new FakeNode()
  }
}

function installFakeAudio() {
  FakeAudioContext.created = 0
  FakeAudioContext.started = []
  FakeAudioContext.oscillators = []
  FakeAudioContext.last = null
  vi.stubGlobal('AudioContext', FakeAudioContext)
}

/** Whether `node` reaches the speakers through no faded-out voice. */
function reachesSpeakers(node: FakeNode): boolean {
  const destination = FakeAudioContext.last?.destination
  if (node === destination) return true
  if (node.gain.fadedOut) return false
  for (const next of node.outputs) if (reachesSpeakers(next)) return true
  return false
}

/** The oscillators started from now on, by the next calls. */
function startedBy(play: () => void): FakeNode[] {
  const before = FakeAudioContext.oscillators.length
  play()
  return FakeAudioContext.oscillators.slice(before)
}

const heard = (oscillators: FakeNode[]) => oscillators.length > 0 && oscillators.every(reachesSpeakers)
const silent = (oscillators: FakeNode[]) => oscillators.length > 0 && !oscillators.some(reachesSpeakers)

describe('sounds', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('picks the most important sound for a move', () => {
    expect(soundForMove({ check: true, captured: 'p' })).toBe('check')
    expect(soundForMove({ check: false, captured: 'p' })).toBe('capture')
    expect(soundForMove({ check: false, castle: 'king' })).toBe('castle')
    expect(soundForMove({ check: false, promotion: 'q' })).toBe('promote')
    expect(soundForMove({ check: false })).toBe('move')
  })

  it('never creates an AudioContext while muted', () => {
    const ctor = vi.fn()
    vi.stubGlobal('AudioContext', ctor)
    const player = new SoundPlayer(true)
    player.play('move')
    player.unlock()
    expect(ctor).not.toHaveBeenCalled()
  })

  it('fails silently when Web Audio is unavailable', () => {
    vi.stubGlobal('AudioContext', undefined)
    expect(() => new SoundPlayer(false).play('capture')).not.toThrow()
    expect(() => new SoundPlayer(false).unlock()).not.toThrow()
  })

  it('a gesture unlocks audio: the context is created and resumed before the first sound', () => {
    installFakeAudio()
    const player = new SoundPlayer()
    player.unlock()
    expect(FakeAudioContext.created).toBe(1)
    expect(FakeAudioContext.started).toEqual([])
    player.play('move')
    expect(FakeAudioContext.created).toBe(1)
    expect(FakeAudioContext.started.length).toBeGreaterThan(0)
  })

  it('plays nothing before the first gesture: a sound never creates the AudioContext itself', () => {
    installFakeAudio()
    const player = new SoundPlayer()
    // The computer opens the game before anyone touched the page.
    player.play('move')
    player.play('win', 0.5)
    expect(FakeAudioContext.created).toBe(0)
    expect(FakeAudioContext.started).toEqual([])
  })

  it('drops a sound that could only start late: audio suspended and no gesture to wake it now', () => {
    installFakeAudio()
    const player = new SoundPlayer()
    player.unlock()
    const context = FakeAudioContext.last!
    // The browser suspended audio meanwhile (a phone call, the tab in the background).
    context.state = 'suspended'
    context.resume.mockClear()
    vi.stubGlobal('navigator', { userActivation: { isActive: false, hasBeenActive: true } })
    player.play('move')
    expect(FakeAudioContext.started).toEqual([])
    expect(context.resume).not.toHaveBeenCalled()

    // During a gesture the sound waits a moment for the audio to start up.
    vi.stubGlobal('navigator', { userActivation: { isActive: true, hasBeenActive: true } })
    expect(heard(startedBy(() => player.play('move')))).toBe(true)
    expect(context.resume).toHaveBeenCalled()
  })

  it('muting silences every sound until the sound is on again', () => {
    installFakeAudio()
    const player = new SoundPlayer()
    player.unlock()
    player.play('move')
    const played = FakeAudioContext.started.length
    expect(played).toBeGreaterThan(0)

    player.setMuted(true)
    expect(player.isMuted()).toBe(true)
    for (const name of ['move', 'capture', 'check', 'castle', 'promote', 'win', 'end', 'warning'] as const) player.play(name)
    expect(FakeAudioContext.started).toHaveLength(played)

    player.setMuted(false)
    expect(heard(startedBy(() => player.play('capture')))).toBe(true)
  })

  it('muting drops what is scheduled or still playing: nothing old comes back with the sound', () => {
    installFakeAudio()
    const player = new SoundPlayer()
    player.unlock()
    const fanfare = startedBy(() => player.play('win', 0.5))
    expect(heard(fanfare)).toBe(true)

    player.setMuted(true)
    player.setMuted(false)
    expect(silent(fanfare)).toBe(true)
    // The next sound plays as usual.
    expect(heard(startedBy(() => player.play('move')))).toBe(true)
  })

  it('each sound can be silenced on its own, before it starts or while it plays', () => {
    installFakeAudio()
    const player = new SoundPlayer()
    player.unlock()
    const check = startedBy(() => player.play('check'))
    let stop = () => {}
    const fanfare = startedBy(() => {
      stop = player.play('win', 0.5)
    })
    expect(heard(fanfare)).toBe(true)
    stop()
    expect(silent(fanfare)).toBe(true)
    expect(heard(check)).toBe(true)
  })

  it('can start a sound a little later, on the audio clock', () => {
    installFakeAudio()
    const player = new SoundPlayer()
    player.unlock()
    player.play('end', 0.5)
    expect(Math.min(...FakeAudioContext.started)).toBeGreaterThanOrEqual(10.5)
  })
})
