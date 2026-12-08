/**
 * The home screen's hero: a chess board in CSS-3D perspective, turning slowly, with standing
 * pieces ("em pé"). Purely decorative (aria-hidden): the screen's title says what matters.
 *
 * How the pieces stand: each one is a billboard. The turntable spins around the board's center
 * and every piece counter-spins by the same angle, around its own base, then stands up against
 * the camera tilt, so it always faces the viewer, upright, wherever its square goes.
 *
 * Cheap on phones: the motion is two CSS keyframe animations on `transform` only (the turntable
 * and, in sync, the pieces' counter-spin). The compositor runs them: no layout or paint per
 * frame. They pause while the tab is hidden or the board is off screen; under
 * prefers-reduced-motion the board stands still, nicely angled.
 *
 * Size: set --hero-size (the board's edge) on the element; it takes about 1.45 x 1.1 of it.
 */
import { useMemo, useRef, type CSSProperties } from 'react'
import { usePrefersReducedMotion } from '../components/useMediaQuery'
import { usePlayback } from '../effects/usePlayback'
import { PieceGlyph } from '../pieces/PieceGlyph'
import { HERO_FEN, heroCell, heroPieces } from './heroPosition'
import './HeroBoard.css'

export interface HeroBoardProps {
  /** Position shown (default HERO_FEN). */
  fen?: string
  className?: string
}

export function HeroBoard({ fen = HERO_FEN, className }: HeroBoardProps) {
  const ref = useRef<HTMLDivElement>(null)
  const reduced = usePrefersReducedMotion()
  const playing = usePlayback(ref)
  const pieces = useMemo(() => heroPieces(fen), [fen])

  return (
    <div
      ref={ref}
      className={className ? `hero3d ${className}` : 'hero3d'}
      aria-hidden="true"
      data-motion={reduced ? 'still' : 'turning'}
      data-playing={playing && !reduced ? 'true' : 'false'}
    >
      <div className="hero3d-scene">
        <div className="hero3d-turntable">
          <div className="hero3d-floor" />
          <div className="hero3d-side hero3d-side--n" />
          <div className="hero3d-side hero3d-side--e" />
          <div className="hero3d-side hero3d-side--s" />
          <div className="hero3d-side hero3d-side--w" />
          <div className="hero3d-board">
            {pieces.map((piece) => (
              <span key={piece.square} className="hero3d-contact" style={cellStyle(piece.square)} />
            ))}
          </div>
          {pieces.map((piece) => (
            <div key={piece.square} className="hero3d-piece" style={cellStyle(piece.square)}>
              <div className="hero3d-spin">
                <div className="hero3d-stand">
                  <PieceGlyph type={piece.type} color={piece.color} className="hero3d-glyph" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function cellStyle(square: string): CSSProperties {
  const { col, row } = heroCell(square)
  return { '--col': col, '--row': row } as CSSProperties
}
