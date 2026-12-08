/**
 * Advantage thermometer: the thin vertical bar beside the board. White's share (ivory) grows
 * from White's side of the board, so it sits at the bottom when White is at the bottom and at
 * the top when the board is flipped; Black's share is graphite. A faint tick marks the middle.
 * The fill glides to each new value (instantly under reduced motion).
 *
 * It fills its container (the game screen's thermometer slot sets the size: about 6-10 px wide,
 * the board's height). Screen readers get a role="meter" with words ("Vantagem pequena das
 * Brancas"); no number is ever shown. Nothing renders when the value is null (feature off or
 * not known yet) or `enabled` is false.
 */
import type { CSSProperties } from 'react'
import type { Color } from '../../game/types'
import { clampShare, describeAdvantage } from './advantageText'
import './Thermometer.css'

export interface ThermometerProps {
  /** White's share of the advantage (0..1, e.g. whiteBarFraction), or null when unknown or off. */
  value: number | null
  /** Color at the bottom of the board. */
  orientation: Color
  /** The viewer's "Termômetro" feature; when false, nothing renders. */
  enabled?: boolean
  className?: string
}

export function Thermometer({ value, orientation, enabled = true, className }: ThermometerProps) {
  if (!enabled || value === null || !Number.isFinite(value)) return null
  const share = clampShare(value)
  const reading = describeAdvantage(share)
  const style = { '--thermo-share': share } as CSSProperties
  return (
    <div
      className={className ? `thermometer ${className}` : 'thermometer'}
      role="meter"
      aria-label="Termômetro de vantagem"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(share * 100)}
      aria-valuetext={reading.text}
      title={reading.text}
      data-orientation={orientation}
      data-level={reading.level}
      style={style}
    >
      <span className="thermometer-track" aria-hidden="true">
        <span className="thermometer-white" />
        <span className="thermometer-middle" />
      </span>
    </div>
  )
}
