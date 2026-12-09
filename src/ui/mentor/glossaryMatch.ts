/**
 * Finds the glossary terms inside a mentor sentence, so GlossaryText can turn them into
 * tooltips. The explainer writes inflected forms ("ficou pendurado", "promoveram", "promova-o",
 * "desenvolve"), so each term has a small pattern of Portuguese word forms.
 * - Only the first occurrence of each term is linked.
 * - Longer terms claim their words first ("xeque-mate" before "xeque").
 * - Terms the message lists but the text never spells out (an en passant capture, a check
 *   given while capturing) come back as `unmatched`: the UI shows them as chips after the
 *   text, so the learner still meets the word.
 */
import { GLOSSARY } from '../../coach/glossary'
import type { GlossaryTermId } from '../../coach/types'

export type GlossarySegment = { kind: 'text'; text: string } | { kind: 'term'; text: string; id: GlossaryTermId }

export interface GlossarySplit {
  segments: GlossarySegment[]
  /** Terms of the message that are not in the text, in the message's order. */
  unmatched: GlossaryTermId[]
}

/** Word forms of each term (case-insensitive, Unicode-aware). */
const FORMS: Record<GlossaryTermId, string> = {
  'xeque-mate': 'xeque-mates?',
  // Not the start of "xeque-mate".
  xeque: 'xeques?(?!-)',
  roque: 'roques?',
  garfo: 'garfos?',
  cravada: 'cravad[oa]s?',
  'en-passant': 'en passant',
  'peca-pendurada': '(?:peças? )?pendurad[oa]s?',
  afogamento: 'afogamentos?|afogad[oa]s?',
  // A verb with its pronoun o, a, lo or la (or a plural) is one word: "promova-o", "promovê-lo".
  promocao: 'promoç(?:ão|ões)|promov\\p{L}*(?:-l?[oa]s?)?',
  desenvolvimento: 'desenvolv\\p{L}*',
  centro: 'centros?',
}

/** Longer and more specific terms first, so they claim their words before shorter ones. */
const PRIORITY: readonly GlossaryTermId[] = [
  'xeque-mate',
  'peca-pendurada',
  'en-passant',
  'desenvolvimento',
  'afogamento',
  'promocao',
  'cravada',
  'xeque',
  'roque',
  'garfo',
  'centro',
]

// Whole words only: no letter, digit or hyphen glued before, no letter or digit after.
const PATTERNS = new Map<GlossaryTermId, RegExp>(
  PRIORITY.map((id) => [id, new RegExp(`(?<![\\p{L}\\p{N}-])(?:${FORMS[id]})(?![\\p{L}\\p{N}])`, 'giu')]),
)

interface Claim {
  start: number
  end: number
  id: GlossaryTermId
}

function firstFreeMatch(text: string, id: GlossaryTermId, claimed: readonly Claim[]): Claim | null {
  const pattern = PATTERNS.get(id)
  if (!pattern) return null
  for (const match of text.matchAll(pattern)) {
    const start = match.index
    const end = start + match[0].length
    if (claimed.every((c) => end <= c.start || start >= c.end)) return { start, end, id }
  }
  return null
}

export function splitGlossaryTerms(text: string, terms: readonly GlossaryTermId[]): GlossarySplit {
  const known = [...new Set(terms)].filter((id) => id in GLOSSARY && PATTERNS.has(id))
  const claimed: Claim[] = []
  for (const id of PRIORITY) {
    if (!known.includes(id)) continue
    const claim = firstFreeMatch(text, id, claimed)
    if (claim) claimed.push(claim)
  }
  claimed.sort((a, b) => a.start - b.start)

  const segments: GlossarySegment[] = []
  let cursor = 0
  for (const claim of claimed) {
    if (claim.start > cursor) segments.push({ kind: 'text', text: text.slice(cursor, claim.start) })
    segments.push({ kind: 'term', text: text.slice(claim.start, claim.end), id: claim.id })
    cursor = claim.end
  }
  if (cursor < text.length) segments.push({ kind: 'text', text: text.slice(cursor) })

  const found = new Set(claimed.map((c) => c.id))
  return { segments, unmatched: known.filter((id) => !found.has(id)) }
}

/** Every glossary term (for free text such as the lesson of the day). */
export const ALL_GLOSSARY_TERMS = PRIORITY
