/**
 * UCI transport over a classic Web Worker (Stockfish.js posts one UCI line per message).
 * - Download progress: right after the worker starts it gets a MessagePort ({ progressPort });
 *   stockfish.js reports its .wasm download there ({ percent, loaded, total }), and every report
 *   goes to `onProgress` (0..1). UciEngine uses it to tell a slow but moving download from a dead
 *   one, and the screen shows it ("Preparando o computador 45%").
 * - A missing engine file fails at once: a failed .wasm download dies silently inside the worker
 *   (stockfish.js's loader rejects a promise nobody handles: no 'error' event, no message), so
 *   the page asks the server about the file itself (HEAD, no download) and reports an HTTP error
 *   (404...) right away. A network error is left to UciEngine's watchdog: the worker may still
 *   get the files from the browser cache.
 */
import type { UciTransport } from './types'

export interface WorkerTransportOptions {
  /** The engine's .wasm file, checked with a HEAD request when the worker starts. */
  wasmUrl?: string
}

export function createWorkerTransport(url: string, options: WorkerTransportOptions = {}): UciTransport {
  let worker: Worker | null = null
  let progressPort: MessagePort | null = null
  return {
    start(onLine, onError, onProgress) {
      try {
        worker = new Worker(url)
      } catch (error) {
        onError(error instanceof Error ? error : new Error(String(error)))
        return
      }
      const current = worker
      worker.onmessage = (event: MessageEvent) => {
        // Lines only; anything else the engine may post is ignored.
        if (typeof event.data !== 'string') return
        for (const line of event.data.split('\n')) {
          if (line.trim()) onLine(line)
        }
      }
      worker.onerror = (event: ErrorEvent) => {
        event.preventDefault()
        onError(new Error(event.message || 'Não foi possível carregar o motor de xadrez'))
      }
      worker.onmessageerror = () => onError(new Error('Mensagem inválida do motor de xadrez'))
      if (onProgress && typeof MessageChannel === 'function') {
        const channel = new MessageChannel()
        progressPort = channel.port1
        progressPort.onmessage = (event: MessageEvent) => {
          const fraction = progressFraction(event.data)
          if (fraction !== null) onProgress(fraction)
        }
        worker.postMessage({ progressPort: channel.port2 }, [channel.port2])
      }
      if (options.wasmUrl) {
        checkFile(options.wasmUrl, (error) => {
          if (worker === current) onError(error)
        })
      }
    },
    send(command) {
      worker?.postMessage(command)
    },
    terminate() {
      progressPort?.close()
      progressPort = null
      worker?.terminate()
      worker = null
    },
  }
}

/** stockfish.js reports { percent (0..1), loaded, total } bytes. */
export function progressFraction(data: unknown): number | null {
  if (typeof data !== 'object' || data === null) return null
  const { percent, loaded, total } = data as { percent?: unknown; loaded?: unknown; total?: unknown }
  if (typeof percent === 'number' && Number.isFinite(percent)) return Math.min(1, Math.max(0, percent))
  if (typeof loaded === 'number' && typeof total === 'number' && total > 0) return Math.min(1, Math.max(0, loaded / total))
  return null
}

/** Asks the server about `url` without downloading it, and reports an HTTP error (404...). */
function checkFile(url: string, onError: (error: Error) => void): void {
  if (typeof fetch !== 'function') return
  fetch(url, { method: 'HEAD', cache: 'no-store' }).then(
    (response) => {
      // 405 / 501: this server does not answer HEAD requests, which says nothing about the file.
      if (!response.ok && response.status !== 405 && response.status !== 501) {
        onError(new Error(`Não foi possível baixar o motor de xadrez (HTTP ${response.status}).`))
      }
    },
    () => {
      // No connection, or the request failed: the worker's own download may still be served by
      // the browser cache. If nothing arrives, UciEngine's loading watchdog gives up.
    },
  )
}
