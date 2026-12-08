/**
 * Stockfish (stockfish.js, "lite" single-threaded WASM build) running in a Web Worker.
 * The files are copied to public/stockfish/ by scripts/copy-stockfish.mjs and loaded relative
 * to import.meta.env.BASE_URL, so they also work under /apps.jogo-de-xadrez/ on GitHub Pages.
 * Single-threaded on purpose: GitHub Pages cannot send the COOP/COEP headers threads need.
 * The worker finds its .wasm next to itself (stockfish.js → stockfish.wasm); the transport also
 * checks that file up front, so a missing one fails at once (see workerTransport.ts).
 */
import { UciEngine } from './UciEngine'
import { createWorkerTransport } from './workerTransport'

export const STOCKFISH_WORKER_PATH = 'stockfish/stockfish.js'
export const STOCKFISH_WASM_PATH = 'stockfish/stockfish.wasm'

function withSlash(base: string): string {
  return base.endsWith('/') ? base : `${base}/`
}

export function stockfishWorkerUrl(base: string = import.meta.env.BASE_URL): string {
  return `${withSlash(base)}${STOCKFISH_WORKER_PATH}`
}

export function stockfishWasmUrl(base: string = import.meta.env.BASE_URL): string {
  return `${withSlash(base)}${STOCKFISH_WASM_PATH}`
}

export function createStockfishEngine(name: string): UciEngine {
  return new UciEngine(name, () => createWorkerTransport(stockfishWorkerUrl(), { wasmUrl: stockfishWasmUrl() }))
}
