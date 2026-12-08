/**
 * "Ver meu resumo": one player's private end-of-game summary. Good moves, mistakes avoided
 * with the mentor and one lesson of the day (a fact-based sentence from the mentor), worded
 * privately ("Só você vê este resumo"). In hot-seat games, pass `playerName` and show it only
 * to that player (after a handover), never both summaries at once.
 *
 * It talks only about the helps the player used: the warnings' card only when their warnings
 * were on, the good moves only when the engine judged some of their moves. The lesson of the day
 * comes from the moves alone (chess.js facts), so every player who moved gets it.
 */
import { useRef, useState, type RefObject } from 'react'
import type { PrivateSummary } from '../../mentor/types'
import { Dialog } from '../components/Dialog'
import { GlossaryText } from './GlossaryText'
import { ALL_GLOSSARY_TERMS } from './glossaryMatch'
import { MentorIcon } from './MentorIcon'
import './PrivateSummaryDialog.css'

export interface PrivateSummaryDialogProps {
  open: boolean
  onClose: () => void
  /** null: the summary could not be put together. */
  summary: PrivateSummary | null
  /** The summary is still being put together ("Preparando seu resumo…"). */
  loading?: boolean
  /** Hot-seat: "Brancas" or "Pretas", to tell whose summary this is. */
  playerName?: string
  /** Focus target after it closes (default: what had focus before it opened). */
  finalFocusRef?: RefObject<HTMLElement | null>
}

function goodMovesLine(summary: PrivateSummary): string {
  const { goodMoves, analysedMoves } = summary
  if (analysedMoves === 1) return goodMoves === 1 ? 'Seu único lance analisado foi bom.' : 'Um lance seu foi analisado.'
  return `${goodMoves} de ${analysedMoves} lances analisados.`
}

function mistakesLine(avoided: number, kept: number): string {
  const changed =
    avoided === 0
      ? 'Você não trocou nenhum lance depois de um aviso.'
      : avoided === 1
        ? 'Você trocou 1 lance arriscado por outro depois de um aviso.'
        : `Você trocou ${avoided} lances arriscados por outros depois dos avisos.`
  if (kept === 0) return changed
  return `${changed} ${kept === 1 ? 'Em 1 lance' : `Em ${kept} lances`}, você viu o aviso e jogou mesmo assim.`
}

/** Why there are no counts: the engine judged none of the player's moves. */
function noCountsLine(summary: PrivateSummary): string {
  return summary.analysisUsed
    ? 'Nesta partida, o motor não avaliou nenhum lance seu.'
    : 'Nesta partida, o motor não avaliou nenhum lance seu: as ajudas que usam o motor ficaram desligadas.'
}

type Content = { kind: 'loading' } | { kind: 'failed' } | { kind: 'summary'; summary: PrivateSummary }

function contentOf(summary: PrivateSummary | null, loading: boolean): Content {
  if (loading) return { kind: 'loading' }
  return summary ? { kind: 'summary', summary } : { kind: 'failed' }
}

export function PrivateSummaryDialog({
  open,
  onClose,
  summary,
  loading = false,
  playerName,
  finalFocusRef,
}: PrivateSummaryDialogProps) {
  const closeRef = useRef<HTMLButtonElement>(null)
  // What it shows while open, kept while the closing animation plays.
  const [shown, setShown] = useState<{ summary: PrivateSummary | null; loading: boolean }>({ summary, loading })
  if (open && (summary !== shown.summary || loading !== shown.loading)) setShown({ summary, loading })
  const content = open ? contentOf(summary, loading) : contentOf(shown.summary, shown.loading)

  return (
    <Dialog
      open={open}
      onClose={onClose}
      className="private-summary"
      eyebrow={
        <>
          <MentorIcon name="lock" size={12} className="private-summary-lock" />
          Só você vê este resumo
        </>
      }
      title={playerName ? `${playerName}, este é o seu resumo` : 'Seu resumo da partida'}
      media={
        <span className="private-summary-emblem">
          <MentorIcon name="star" size={36} />
        </span>
      }
      initialFocusRef={closeRef}
      finalFocusRef={finalFocusRef}
      actions={
        <button ref={closeRef} type="button" className="btn btn-primary" onClick={onClose}>
          Fechar
        </button>
      }
    >
      {content.kind === 'summary' ? (
        <SummaryBody summary={content.summary} />
      ) : content.kind === 'loading' ? (
        <p className="private-summary-loading" role="status">
          Preparando seu resumo…
        </p>
      ) : (
        <p className="private-summary-empty">Não foi possível montar o seu resumo desta vez.</p>
      )}
    </Dialog>
  )
}

function SummaryBody({ summary }: { summary: PrivateSummary }) {
  const counted = summary.analysedMoves > 0
  const warnings = summary.warningsUsed === true
  // The lesson needs no help: it comes from the player's own moves (none: nothing to tell).
  const lesson = summary.movesPlayed === 0 ? '' : summary.lesson
  return (
    <div className="private-summary-body">
      {(counted || warnings) && (
        <dl className="private-summary-stats">
          {counted && (
            <div className="private-summary-stat" data-kind="good">
              <dt>Lances bons</dt>
              <dd>
                <span className="private-summary-number">{summary.goodMoves}</span>
                <span className="private-summary-detail">{goodMovesLine(summary)}</span>
              </dd>
            </div>
          )}
          {warnings && (
            <div className="private-summary-stat" data-kind="avoided">
              <dt>Erros evitados com o mentor</dt>
              <dd>
                <span className="private-summary-number">{summary.mistakesAvoided}</span>
                <span className="private-summary-detail">
                  {mistakesLine(summary.mistakesAvoided, summary.warningsKept ?? 0)}
                </span>
              </dd>
            </div>
          )}
        </dl>
      )}
      {!counted && <p className="private-summary-empty">{noCountsLine(summary)}</p>}
      {lesson && (
        <section className="private-summary-lesson" aria-label="Aprendizado do dia">
          <p className="private-summary-lesson-label" aria-hidden="true">
            Aprendizado do dia
          </p>
          <p className="private-summary-lesson-text">
            <GlossaryText text={lesson} terms={ALL_GLOSSARY_TERMS} />
          </p>
        </section>
      )}
    </div>
  )
}
