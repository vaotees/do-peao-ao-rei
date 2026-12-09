/**
 * "Como as peças andam": six cards (Rei, Dama, Torre, Bispo, Cavalo, Peão). Each one shows the
 * movement animated on a mini-board, the value in points and a "dica de ouro". Under
 * prefers-reduced-motion the mini-boards are still diagrams with the reachable squares marked.
 * Glossary terms in the texts ("roque", "xeque-mate", "centro", "en passant") are the mentor's
 * toggletips, so they explain themselves to players who play without the mentor too.
 * The footer invites to play; it names the mentor as an option, never as a given.
 */
import { useId } from 'react'
import { Icon } from '../components/Icon'
import { usePrefersReducedMotion } from '../components/useMediaQuery'
import { describeDemo, PIECE_GUIDE, type PieceGuideEntry } from '../guide/guideContent'
import { MiniBoard } from '../guide/MiniBoard'
import { PIECE_DEMOS } from '../guide/pieceDemos'
import { GlossaryText } from '../mentor/GlossaryText'
import { ALL_GLOSSARY_TERMS } from '../mentor/glossaryMatch'
import { PieceGlyph } from '../pieces/PieceGlyph'
import './PiecesGuideScreen.css'

export interface PiecesGuideScreenProps {
  /** "Voltar". */
  onBack: () => void
  /** "Começar a jogar". */
  onStart: () => void
}

export const GUIDE_TITLE = 'Como as peças andam'

/** Guide text with every glossary term it uses as a toggletip (inline: goes inside a <p>). */
function GuideText({ text }: { text: string }) {
  return <GlossaryText text={text} terms={ALL_GLOSSARY_TERMS} />
}

export function PiecesGuideScreen({ onBack, onStart }: PiecesGuideScreenProps) {
  const titleId = useId()
  const reduced = usePrefersReducedMotion()
  return (
    <div className="guide-screen">
      <article className="guide-page" aria-labelledby={titleId}>
        <header className="guide-header">
          <button type="button" className="btn btn-ghost guide-back" onClick={onBack}>
            <Icon name="chevron-down" className="guide-back-icon" />
            Voltar
          </button>
          {/* Takes the focus when the app opens this screen (tabIndex -1: not in the Tab order). */}
          <h1 id={titleId} className="guide-title" tabIndex={-1}>
            {GUIDE_TITLE}
          </h1>
          <p className="guide-intro">
            Cada peça anda de um jeito. Veja o caminho de cada uma, quanto ela vale e uma dica de ouro. Os pontos
            ajudam a saber se uma troca vale a pena.
          </p>
        </header>

        <ul className="guide-grid">
          {PIECE_GUIDE.map((entry) => (
            <li key={entry.type} className="guide-grid-item">
              <GuideCard entry={entry} animated={!reduced} />
            </li>
          ))}
        </ul>

        <footer className="guide-footer">
          <p className="guide-footer-text">Pronto para tentar? Se quiser, o mentor ajuda você a cada lance.</p>
          <button type="button" className="btn btn-primary guide-start" onClick={onStart}>
            Começar a jogar
          </button>
        </footer>
      </article>
    </div>
  )
}

/** "3 pontos"; for the King, "não tem preço" stands out and the reason follows. */
function ValueText({ entry }: { entry: PieceGuideEntry }) {
  const split = entry.points === null ? entry.value.indexOf(':') : -1
  if (split < 0) return <strong className="guide-card-points">{entry.value}</strong>
  // One inline run, so the reason wraps like a sentence instead of as its own flex item.
  return (
    <span className="guide-card-amount">
      <strong className="guide-card-points">{entry.value.slice(0, split)}</strong>
      <GuideText text={entry.value.slice(split)} />
    </span>
  )
}

function GuideCard({ entry, animated }: { entry: PieceGuideEntry; animated: boolean }) {
  const titleId = useId()
  const demo = PIECE_DEMOS[entry.type]
  return (
    <section className="guide-card" aria-labelledby={titleId} data-piece={entry.type}>
      <header className="guide-card-head">
        <span className="guide-card-mark" aria-hidden="true">
          <PieceGlyph type={entry.type} color="w" />
        </span>
        <h2 id={titleId} className="guide-card-title">
          {entry.name}
        </h2>
        {entry.points !== null && (
          <span className="guide-card-pips" aria-hidden="true">
            {Array.from({ length: entry.points }, (_, index) => (
              <i key={index} className="guide-card-pip" />
            ))}
          </span>
        )}
      </header>

      <MiniBoard demo={demo} label={describeDemo(demo, animated)} className="guide-card-board" />

      <p className="guide-card-move">
        <GuideText text={entry.movement} />
      </p>

      <p className="guide-card-value">
        <span className="guide-card-label">Valor</span> <ValueText entry={entry} />
      </p>

      <div className="guide-card-tip">
        <p className="guide-card-label guide-card-label--tip">
          <svg className="guide-card-star" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M12 2.8l2.7 5.9 6.4.7-4.8 4.3 1.3 6.3L12 16.8 6.4 20l1.3-6.3L2.9 9.4l6.4-.7z" />
          </svg>
          Dica de ouro
        </p>
        <p className="guide-card-tip-text">
          <GuideText text={entry.tip} />
        </p>
      </div>
    </section>
  )
}
