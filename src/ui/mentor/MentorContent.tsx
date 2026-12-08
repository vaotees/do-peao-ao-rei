/**
 * What the mentor says, shared by the desktop card and the phone sheet:
 * - the current message (typing in on the desktop card; instant under reduced motion), its
 *   glossary terms as toggletips and the implied terms as chips;
 * - otherwise "Preparando o mentor…" while the analysis engine loads, a calm error line, or an
 *   idle line explaining how the viewer's own help shows up;
 * - "Por quê?" (only when the message has a `why`) and "Dica" (only when `canHint`).
 * MentorOrb is the mentor's "light": its color follows the message tone.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { MentorMessage, MessageTone } from '../../coach/types'
import type { MentorView } from '../../mentor/types'
import { Icon } from '../components/Icon'
import { usePrefersReducedMotion } from '../components/useMediaQuery'
import { GlossaryChips, GlossarySegments, GlossaryText } from './GlossaryText'
import { splitGlossaryTerms } from './glossaryMatch'
import { MentorIcon, type MentorIconName } from './MentorIcon'
import { STATUS_ERROR, STATUS_PREPARING, STATUS_PREPARING_DETAIL, idleLine } from './mentorText'
import { useTypewriter } from './useTypewriter'
import './mentorTone.css'
import './MentorContent.css'

export type OrbTone = MessageTone | 'idle'

const ORB_GLYPH: Record<OrbTone, MentorIconName> = {
  idle: 'sparkle',
  info: 'info',
  praise: 'check',
  warning: 'alert',
  danger: 'alert',
}

export interface MentorOrbProps {
  tone: OrbTone
  /** Loading or thinking: the light breathes (still under reduced motion). */
  busy?: boolean
  size?: 'sm' | 'md'
  className?: string
}

/** The mentor's light: a small glowing orb tinted by the tone, with a shape for each tone. */
export function MentorOrb({ tone, busy = false, size = 'md', className }: MentorOrbProps) {
  const classes = ['mentor-orb', `mentor-orb--${size}`, busy && 'is-busy', className].filter(Boolean).join(' ')
  return (
    <span className={classes} data-tone={tone} aria-hidden="true">
      <MentorIcon name={ORB_GLYPH[tone]} size="62%" className="mentor-orb-glyph" />
    </span>
  )
}

export interface MentorContentProps {
  view: MentorView
  /** "Dica" pressed. */
  onHint: () => void
  /** Type new messages in (desktop card). The phone sheet shows them at once. */
  animate?: boolean
}

export function MentorContent({ view, onHint, animate = false }: MentorContentProps) {
  const { message, engineStatus, canHint } = view
  const whyId = useId()
  // "Por quê?" belongs to one message: a new message starts closed (no effect needed).
  const [whyFor, setWhyFor] = useState<MentorMessage | null>(null)
  const whyOpen = message !== null && whyFor === message
  const hasWhy = Boolean(message?.why)
  const whyRef = useRef<HTMLDivElement>(null)
  const reducedMotion = usePrefersReducedMotion()

  // The answer opens under the buttons: when the card (or the sheet) has to scroll for it, it
  // comes into view instead of opening out of sight.
  useEffect(() => {
    if (!whyOpen) return
    whyRef.current?.scrollIntoView?.({ block: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth' })
  }, [whyOpen, reducedMotion])

  return (
    <div className="mentor-content" data-tone={message?.tone ?? 'idle'}>
      {message ? (
        <MentorMessageText message={message} animate={animate} />
      ) : engineStatus === 'loading' ? (
        <div className="mentor-preparing">
          <p className="mentor-preparing-title">{STATUS_PREPARING}</p>
          <p className="mentor-preparing-detail">{STATUS_PREPARING_DETAIL}</p>
          <span className="mentor-preparing-bar" aria-hidden="true" />
        </div>
      ) : engineStatus === 'error' ? (
        <p className="mentor-idle">{STATUS_ERROR}</p>
      ) : (
        <p className="mentor-idle">{idleLine(view.settings)}</p>
      )}

      {(hasWhy || canHint) && (
        <div className="mentor-actions">
          {hasWhy && (
            <button
              type="button"
              className="btn btn-ghost mentor-action mentor-why-toggle"
              aria-expanded={whyOpen}
              aria-controls={whyId}
              onClick={() => setWhyFor(whyOpen ? null : message)}
            >
              Por quê?
              <Icon name="chevron-down" size={18} className="mentor-why-chevron" />
            </button>
          )}
          {canHint && (
            <button type="button" className="btn mentor-action mentor-hint" onClick={onHint}>
              <MentorIcon name="hint" size={18} />
              Dica
            </button>
          )}
        </div>
      )}

      {message?.why && (
        <div ref={whyRef} id={whyId} className="mentor-why" hidden={!whyOpen}>
          <p>
            <GlossaryText text={message.why} terms={message.terms} />
          </p>
        </div>
      )}
    </div>
  )
}

/** The message text, typing in when `animate` is on (and motion is welcome). */
function MentorMessageText({ message, animate }: { message: MentorMessage; animate: boolean }) {
  const reducedMotion = usePrefersReducedMotion()
  const typing = useTypewriter(message.text, message, animate && !reducedMotion)
  const { segments, unmatched } = useMemo(() => splitGlossaryTerms(message.text, message.terms), [message])

  return (
    <div className="mentor-message">
      {typing.done ? (
        <p className="mentor-text">
          <GlossarySegments segments={segments} />
        </p>
      ) : (
        <>
          {/* Sighted users see the text type in; assistive tech gets the whole sentence at once.
              The part still to come is laid out (transparent), so lines never jump. */}
          <p className="mentor-text mentor-text--typing" aria-hidden="true" onClick={typing.finish}>
            {message.text.slice(0, typing.shown)}
            <span className="mentor-caret" />
            <span className="mentor-text-rest">{message.text.slice(typing.shown)}</span>
          </p>
          <p className="visually-hidden">{message.text}</p>
        </>
      )}
      <GlossaryChips terms={unmatched} pending={!typing.done} />
    </div>
  )
}
