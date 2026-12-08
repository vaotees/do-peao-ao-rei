/**
 * Player chip shown above and below the board: avatar, name, whose turn it is (a soft glow, plus
 * text for screen readers), check / result badges, captured pieces and material advantage.
 */
import { useId } from 'react'
import { otherColor, type Color, type PieceSymbol } from '../../game/types'
import { PieceGlyph } from '../pieces/PieceGlyph'
import { capturedSummaryPt, pointsPt } from './gameText'
import './PlayerChip.css'

export type PlayerOutcome = 'won' | 'lost' | 'draw'

export interface PlayerChipProps {
  color: Color
  name: string
  /** This player is to move (the game is not over). */
  isTurn: boolean
  /** This player's King is in check. */
  inCheck?: boolean
  /** Pieces this player captured (of the opponent's color), most valuable first. */
  captured: readonly PieceSymbol[]
  /** Material advantage in points for this player; shown only when positive. */
  advantage: number
  outcome?: PlayerOutcome | null
  /** 'sm' (phones) shows one piece per type with a count; 'md' stacks every piece. */
  size?: 'sm' | 'md'
  className?: string
}

/** One group per piece type, in the order the types first appear (most valuable first). */
function groupPieces(pieces: readonly PieceSymbol[]): [PieceSymbol, number][] {
  const counts = new Map<PieceSymbol, number>()
  for (const piece of pieces) counts.set(piece, (counts.get(piece) ?? 0) + 1)
  return [...counts]
}

const BADGES: Record<PlayerOutcome | 'check', { text: string; tone: string } | null> = {
  check: { text: 'Xeque!', tone: 'danger' },
  won: { text: 'Venceu!', tone: 'gold' },
  draw: { text: 'Empate', tone: 'neutral' },
  lost: null,
}

export function PlayerChip({
  color,
  name,
  isTurn,
  inCheck = false,
  captured,
  advantage,
  outcome = null,
  size = 'md',
  className,
}: PlayerChipProps) {
  const nameId = useId()
  const badge = outcome ? BADGES[outcome] : inCheck ? BADGES.check : null
  const groups = groupPieces(captured)
  const capturedColor = otherColor(color)
  const materialText = [
    captured.length > 0 ? `Peças capturadas: ${capturedSummaryPt(captured)}.` : '',
    advantage > 0 ? `Vantagem de ${pointsPt(advantage)}.` : '',
  ]
    .filter(Boolean)
    .join(' ')

  const classes = [
    'player-chip',
    `player-chip--${color}`,
    `player-chip--${size}`,
    isTurn && 'is-turn',
    inCheck && !outcome && 'is-check',
    outcome && `is-${outcome}`,
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={classes} role="group" aria-labelledby={nameId}>
      <span className="player-chip-avatar" aria-hidden="true">
        <PlayerAvatar color={color} />
      </span>
      <div className="player-chip-identity">
        <span id={nameId} className="player-chip-name">
          {name}
        </span>
        {isTurn && <span className="visually-hidden">, vez de jogar</span>}
        {isTurn && <span className="player-chip-turn-dot" aria-hidden="true" />}
        {badge && <span className={`player-chip-badge player-chip-badge--${badge.tone}`}>{badge.text}</span>}
      </div>
      <div className="player-chip-material">
        {materialText && <span className="visually-hidden">{materialText}</span>}
        {groups.length > 0 && (
          <span className="player-chip-captured" aria-hidden="true" data-dense={captured.length > 7 || undefined}>
            {groups.map(([piece, count]) => (
              <span key={piece} className="player-chip-group">
                {size === 'sm' ? (
                  // Small chips: one piece per type and a count, easy to read on a phone.
                  <>
                    <PieceGlyph type={piece} color={capturedColor} className="player-chip-piece" />
                    {count > 1 && <span className="player-chip-count">×{count}</span>}
                  </>
                ) : (
                  Array.from({ length: count }, (_, index) => (
                    <PieceGlyph key={index} type={piece} color={capturedColor} className="player-chip-piece" />
                  ))
                )}
              </span>
            ))}
          </span>
        )}
        {advantage > 0 && (
          <span className="player-chip-advantage" aria-hidden="true">
            +{advantage}
          </span>
        )}
      </div>
    </div>
  )
}

/** Geometric avatar: a pawn-shaped figure on a disc in the player's color. */
function PlayerAvatar({ color }: { color: Color }) {
  const clipId = useId()
  return (
    <svg className={`player-avatar player-avatar--${color}`} viewBox="0 0 40 40" focusable="false">
      <defs>
        <clipPath id={clipId}>
          <circle cx="20" cy="20" r="18.5" />
        </clipPath>
      </defs>
      <circle className="player-avatar-disc" cx="20" cy="20" r="18.5" />
      <g className="player-avatar-figure" clipPath={`url(#${clipId})`}>
        <circle cx="20" cy="14.6" r="5.6" />
        <path d="M14.4 21.6h11.2l-1.7 3.1c3.7 1.6 6.2 5.1 6.7 9.3L31 41H9l.4-7c.5-4.2 3-7.7 6.7-9.3z" />
      </g>
      <circle className="player-avatar-ring" cx="20" cy="20" r="18.5" />
    </svg>
  )
}
