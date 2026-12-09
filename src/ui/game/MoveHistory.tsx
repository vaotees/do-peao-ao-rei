/**
 * Collapsible move list in Portuguese notation (R, D, T, B, C; pawns without a letter).
 * It shows the moves and nothing else: no annotations, icons or marks of any kind (private
 * mentor help must never leak here). The latest move is highlighted and kept in view.
 * The list's scroll box is a focusable, labelled region ("Histórico de lances"), so keyboard
 * users can scroll back to older moves too (Safari never focuses a scroll box by itself).
 * A fixed notation key (the same for everyone) closes the card; on short windows it folds behind
 * a small button (foldLegend), so the mentor's card keeps its room.
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { toNotationRows } from '../../game/notation'
import { COLOR_NAME_PT } from '../../game/pieceInfo'
import type { Color, MoveRecord } from '../../game/types'
import { Icon } from '../components/Icon'
import { prefersReducedMotion } from '../components/useMediaQuery'
import './MoveHistory.css'

/** Notation key: the letters used on screen (pawn moves have no letter). */
const LEGEND: readonly (readonly [string, string])[] = [
  ['R', 'Rei'],
  ['D', 'Dama'],
  ['T', 'Torre'],
  ['B', 'Bispo'],
  ['C', 'Cavalo'],
  ['', 'Peão: sem letra'],
]

export interface MoveHistoryProps {
  history: readonly MoveRecord[]
  /** Side to move; before the first move it is the side that starts (told in the empty state). */
  sideToMove?: Color
  /** Expanded on desktop, collapsed on phones. */
  defaultExpanded?: boolean
  /** Level of the heading that wraps the toggle button. */
  headingLevel?: 2 | 3
  /** The notation key folds behind a "Letras das peças" button (desktop windows under 700 px of height). */
  foldLegend?: boolean
  className?: string
}

export function MoveHistory({
  history,
  sideToMove,
  defaultExpanded = true,
  headingLevel = 2,
  foldLegend = false,
  className,
}: MoveHistoryProps) {
  const [expanded, setExpanded] = useState(defaultExpanded)
  const [legendOpen, setLegendOpen] = useState(false)
  const bodyId = useId()
  const legendId = useId()
  const scrollRef = useRef<HTMLDivElement>(null)
  const rows = useMemo(() => toNotationRows(history), [history])
  const latestPly = history.length
  const Heading = headingLevel === 3 ? 'h3' : 'h2'

  // Keep the latest move in view (scrolls the list only, never the page).
  useLayoutEffect(() => {
    const box = scrollRef.current
    if (!expanded || !box || latestPly === 0) return
    const top = box.scrollHeight
    if (typeof box.scrollTo === 'function') {
      box.scrollTo({ top, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
    } else {
      box.scrollTop = top
    }
  }, [latestPly, expanded])

  // The list's box changes size too (on a desktop the mentor's card above it grows and shrinks,
  // the window is resized): the latest move stays in view, unless the player scrolled up to read
  // older moves.
  const hasMoves = latestPly > 0
  useEffect(() => {
    const box = scrollRef.current
    if (!expanded || !hasMoves || !box || typeof ResizeObserver === 'undefined') return
    let atEnd = true
    const onScroll = () => {
      atEnd = box.scrollTop + box.clientHeight >= box.scrollHeight - 4
    }
    const observer = new ResizeObserver(() => {
      if (atEnd) box.scrollTop = box.scrollHeight
    })
    box.addEventListener('scroll', onScroll, { passive: true })
    observer.observe(box)
    return () => {
      observer.disconnect()
      box.removeEventListener('scroll', onScroll)
    }
  }, [expanded, hasMoves])

  const legend = (id: string, hidden: boolean) => (
    <ul id={id} className="history-legend" aria-label="Letras das peças" hidden={hidden}>
      {LEGEND.map(([letter, name]) => (
        <li key={name}>
          {letter && <span className="history-legend-letter">{letter}</span>} {name}
        </li>
      ))}
    </ul>
  )

  const cell = (entry: { ply: number; san: string } | undefined) => {
    if (!entry) return <td className="history-move history-move--empty" />
    const isLatest = entry.ply === latestPly
    return (
      <td className={isLatest ? 'history-move is-latest' : 'history-move'} aria-current={isLatest ? 'true' : undefined}>
        {entry.san}
      </td>
    )
  }

  return (
    <section
      className={className ? `history ${className}` : 'history'}
      data-expanded={expanded}
      data-fold-legend={foldLegend || undefined}
    >
      <Heading className="history-heading">
        <button
          type="button"
          className="history-toggle"
          aria-expanded={expanded}
          aria-controls={bodyId}
          onClick={() => setExpanded((value) => !value)}
        >
          <Icon name="list" className="history-icon" />
          <span className="history-title">Lances</span>{' '}
          <span className="history-count">{history.length}</span>
          <Icon name="chevron-down" className="history-chevron" />
        </button>
      </Heading>
      <div id={bodyId} className="history-body" hidden={!expanded}>
        {rows.length === 0 ? (
          <p className="history-empty">
            Nenhum lance ainda.{sideToMove && ` As ${COLOR_NAME_PT[sideToMove]} começam.`}
          </p>
        ) : (
          <>
            <div className="history-columns" aria-hidden="true">
              <span />
              <span>Brancas</span>
              <span>Pretas</span>
            </div>
            {/* Tab reaches the list and the arrow keys scroll it. Its name is not the table's caption,
                so screen readers do not say the same words twice. */}
            <div
              ref={scrollRef}
              className="history-scroll"
              tabIndex={0}
              role="region"
              aria-label="Histórico de lances"
            >
              <table className="history-table">
                <caption className="visually-hidden">Lances da partida</caption>
                <colgroup>
                  <col className="history-col-number" />
                  <col />
                  <col />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col" className="visually-hidden">
                      Número
                    </th>
                    <th scope="col" className="visually-hidden">
                      Brancas
                    </th>
                    <th scope="col" className="visually-hidden">
                      Pretas
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={`${row.moveNumber}-${row.white?.ply ?? row.black?.ply}`}>
                      <th scope="row" className="history-number">
                        {row.moveNumber}.
                      </th>
                      {cell(row.white)}
                      {cell(row.black)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {foldLegend ? (
          <div className="history-key">
            <button
              type="button"
              className="history-key-toggle"
              aria-expanded={legendOpen}
              aria-controls={legendId}
              onClick={() => setLegendOpen((open) => !open)}
            >
              Letras das peças
              <Icon name="chevron-down" size={16} className="history-key-chevron" />
            </button>
            {legend(legendId, !legendOpen)}
          </div>
        ) : (
          legend(legendId, false)
        )}
      </div>
    </section>
  )
}
