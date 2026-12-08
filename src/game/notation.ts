/**
 * Portuguese algebraic notation for display.
 * Internally the app always uses chess.js SAN (K, Q, R, B, N). On screen we show the
 * Portuguese letters: Rei = R, Dama = D, Torre = T, Bispo = B, Cavalo = C; pawns have no letter.
 */
import type { MoveRecord } from './types'

const EN_TO_PT: Record<string, string> = {
  K: 'R',
  Q: 'D',
  R: 'T',
  B: 'B',
  N: 'C',
}

/**
 * Converts a chess.js SAN string ("Nbd7", "exd8=Q+", "O-O-O", "Kxe2#") to Portuguese
 * ("Cbd7", "exd8=D+", "O-O-O", "Rxe2#"). Mapping is done character by character so that
 * K→R and R→T never interfere with each other. Castling ("O") and files (lowercase) are kept.
 */
export function toPortugueseSan(san: string): string {
  let out = ''
  for (const ch of san) out += EN_TO_PT[ch] ?? ch
  return out
}

export interface NotationRow {
  moveNumber: number
  white?: { ply: number; san: string }
  black?: { ply: number; san: string }
}

/** Groups move records into numbered rows ("1. e4 e5"), already in Portuguese notation. */
export function toNotationRows(history: readonly MoveRecord[]): NotationRow[] {
  const rows: NotationRow[] = []
  for (const record of history) {
    const entry = { ply: record.ply, san: toPortugueseSan(record.san) }
    const last = rows[rows.length - 1]
    if (record.color === 'w') {
      rows.push({ moveNumber: record.moveNumber, white: entry })
    } else if (last && last.moveNumber === record.moveNumber && !last.black) {
      last.black = entry
    } else {
      // Game started with Black to move (custom position): "1... e5".
      rows.push({ moveNumber: record.moveNumber, black: entry })
    }
  }
  return rows
}
