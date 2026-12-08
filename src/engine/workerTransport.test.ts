import { afterEach, describe, expect, it, vi } from 'vitest'
import { stockfishWasmUrl, stockfishWorkerUrl } from './stockfish'
import { createWorkerTransport, progressFraction } from './workerTransport'

/** Stand-in for the browser's Worker: records what the page posts to it. */
class FakeWorker {
  static created: FakeWorker[] = []
  readonly url: string
  posted: { message: unknown; transfer?: Transferable[] }[] = []
  terminated = false
  onmessage: ((event: MessageEvent) => void) | null = null
  onerror: ((event: ErrorEvent) => void) | null = null
  onmessageerror: (() => void) | null = null

  constructor(url: string) {
    this.url = url
    FakeWorker.created.push(this)
  }

  postMessage(message: unknown, transfer?: Transferable[]) {
    this.posted.push({ message, transfer })
  }

  terminate() {
    this.terminated = true
  }

  /** What stockfish.js does with the port it gets: reports its download there. */
  progressPort(): MessagePort {
    const found = this.posted.find(
      (entry) => typeof entry.message === 'object' && entry.message !== null && 'progressPort' in entry.message,
    )
    if (!found) throw new Error('no progress port was handed to the worker')
    return (found.message as { progressPort: MessagePort }).progressPort
  }
}

function stubBrowser(headStatus: number | 'offline' = 200) {
  FakeWorker.created = []
  vi.stubGlobal('Worker', FakeWorker)
  const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => {
    if (headStatus === 'offline') throw new TypeError('Failed to fetch')
    return new Response(null, { status: headStatus })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

/** Lets the HEAD request and the port's messages arrive. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('worker transport', () => {
  it('passes the engine lines on, one by one, and ignores anything else', () => {
    stubBrowser()
    const transport = createWorkerTransport('/sf.js')
    const lines: string[] = []
    transport.start((line) => lines.push(line), () => {})
    const worker = FakeWorker.created[0]
    worker.onmessage?.(new MessageEvent('message', { data: 'id name Stockfish\nuciok\n' }))
    worker.onmessage?.(new MessageEvent('message', { data: { percent: 0.5 } }))
    expect(lines).toEqual(['id name Stockfish', 'uciok'])
    transport.send('isready')
    expect(worker.posted.at(-1)?.message).toBe('isready')
  })

  it('hands the worker a port for its download progress, and reports it', async () => {
    stubBrowser()
    const transport = createWorkerTransport('/sf.js')
    const progress: number[] = []
    transport.start(() => {}, () => {}, (fraction) => progress.push(fraction))
    const worker = FakeWorker.created[0]
    const entry = worker.posted[0]
    expect(entry.transfer).toHaveLength(1)
    const port = worker.progressPort()
    port.postMessage({ percent: 0.25, loaded: 461_493, total: 1_845_971 })
    port.postMessage({ loaded: 1_845_971, total: 1_845_971 })
    port.postMessage('not progress')
    await settle()
    expect(progress).toEqual([0.25, 1])
    transport.terminate()
    port.close()
  })

  it('fails at once when the engine file is missing on the server', async () => {
    const fetchMock = stubBrowser(404)
    const transport = createWorkerTransport('/sf.js', { wasmUrl: '/sf.wasm' })
    const onError = vi.fn()
    transport.start(() => {}, onError)
    await settle()
    expect(fetchMock).toHaveBeenCalledWith('/sf.wasm', expect.objectContaining({ method: 'HEAD' }))
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError.mock.calls[0][0].message).toContain('HTTP 404')
    transport.terminate()
  })

  it('leaves network errors and servers without HEAD to the loading watchdog', async () => {
    for (const status of ['offline', 405, 200] as const) {
      stubBrowser(status)
      const transport = createWorkerTransport('/sf.js', { wasmUrl: '/sf.wasm' })
      const onError = vi.fn()
      transport.start(() => {}, onError)
      await settle()
      expect(onError).not.toHaveBeenCalled()
      transport.terminate()
    }
  })

  it('says nothing more once it was terminated', async () => {
    stubBrowser(404)
    const transport = createWorkerTransport('/sf.js', { wasmUrl: '/sf.wasm' })
    const onError = vi.fn()
    transport.start(() => {}, onError)
    transport.terminate()
    await settle()
    expect(onError).not.toHaveBeenCalled()
    expect(FakeWorker.created[0].terminated).toBe(true)
  })

  it('reports a Worker that cannot even start', () => {
    stubBrowser()
    vi.stubGlobal(
      'Worker',
      class {
        constructor() {
          throw new Error('blocked')
        }
      },
    )
    const onError = vi.fn()
    createWorkerTransport('/sf.js').start(() => {}, onError)
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'blocked' }))
  })
})

describe('progress messages', () => {
  it('reads percent, or loaded / total, clamped to 0..1', () => {
    expect(progressFraction({ percent: 0.42 })).toBe(0.42)
    expect(progressFraction({ loaded: 50, total: 200 })).toBe(0.25)
    expect(progressFraction({ percent: 1.2 })).toBe(1)
    expect(progressFraction({ loaded: 5, total: 0 })).toBeNull()
    expect(progressFraction('info depth 1')).toBeNull()
    expect(progressFraction(null)).toBeNull()
  })
})

describe('Stockfish file locations', () => {
  it('lives under the app base, worker and .wasm side by side', () => {
    expect(stockfishWorkerUrl('/apps.jogo-de-xadrez/')).toBe('/apps.jogo-de-xadrez/stockfish/stockfish.js')
    expect(stockfishWasmUrl('/apps.jogo-de-xadrez')).toBe('/apps.jogo-de-xadrez/stockfish/stockfish.wasm')
  })
})
