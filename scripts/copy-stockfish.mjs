// Copies the Stockfish "lite single-threaded" WASM build from node_modules/stockfish
// into public/stockfish/, so Vite serves it (dev) and ships it (build) under BASE_URL.
// Single-threaded on purpose: GitHub Pages cannot send the COOP/COEP headers that the
// multi-threaded builds require. Runs on postinstall, predev and prebuild.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const pkgDir = dirname(require.resolve('stockfish/package.json'))
const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'))
const binDir = join(pkgDir, 'bin')
const outDir = join(root, 'public', 'stockfish')

const files = readdirSync(binDir)
const js = files.find((f) => /^stockfish-[\d.]+-lite-single\.js$/.test(f))
const wasm = files.find((f) => /^stockfish-[\d.]+-lite-single\.wasm$/.test(f))
if (!js || !wasm) {
  console.error('[copy-stockfish] Lite single-threaded build not found in', binDir)
  process.exit(1)
}

mkdirSync(outDir, { recursive: true })

// Fixed names: the worker derives the .wasm URL from its own URL (replacing .js by .wasm).
const copies = [
  [join(binDir, js), join(outDir, 'stockfish.js')],
  [join(binDir, wasm), join(outDir, 'stockfish.wasm')],
  [join(pkgDir, 'Copying.txt'), join(outDir, 'COPYING.txt')],
]

let copied = 0
for (const [from, to] of copies) {
  if (existsSync(to) && statSync(to).size === statSync(from).size && statSync(to).mtimeMs >= statSync(from).mtimeMs) continue
  copyFileSync(from, to)
  copied++
}
writeFileSync(join(outDir, 'VERSION.txt'), `stockfish.js ${pkg.version} (${js})\n`)
console.log(`[copy-stockfish] ${copied ? `copied ${copied} file(s)` : 'up to date'} -> public/stockfish (${js})`)
