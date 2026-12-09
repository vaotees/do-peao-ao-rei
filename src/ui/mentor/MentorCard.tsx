/**
 * The private mentor on wide screens: a floating glass "conversation" card for the top of the
 * game screen's side column, above the move list. One message at a time, typed in (instantly
 * under reduced motion), with the tone as the color of the mentor's light; glossary terms as
 * toggletips; "Por quê?" when the message explains itself and "Dica" when a hint is available;
 * "Preparando o mentor…" while the analysis engine loads and a subtle "pensando…" while it works.
 * New messages are announced politely to screen readers.
 *
 * Privacy: it renders the ACTIVE viewer's MentorView only, and nothing at all when every help
 * is off (view.enabled false). It keeps no state of its own beyond the current message, but
 * key it by the active seat anyway (key={seat.id}) so a hot-seat switch starts from scratch.
 * It says "Só você vê" only while that is true (`helpIsPrivate`): between two friends who
 * turned the curtain off, both see the card, and it says nothing about privacy.
 *
 * Keyboard focus never falls off the page: "Dispensar mensagem" moves it to the card's title
 * (the button goes away with the message), and so does any of the card's buttons that goes away
 * while it has the focus.
 */
import { useId, useRef } from 'react'
import type { MentorActions, MentorView } from '../../mentor/types'
import { IconButton } from '../components/IconButton'
import { LiveRegion } from '../components/LiveRegion'
import { MentorIconButton } from './MentorButtons'
import { MentorContent, MentorOrb } from './MentorContent'
import { MentorIcon } from './MentorIcon'
import { objectKey } from './messageKey'
import { STATUS_PREPARING, STATUS_THINKING } from './mentorText'
import { useFocusRescue } from './useFocusRescue'
import { useMentorAnnouncement } from './useMentorAnnouncement'
import './MentorCard.css'

export interface MentorCardProps {
  view: MentorView
  actions: Pick<MentorActions, 'requestHint' | 'dismissMessage'>
  /** Opens the viewer's own mentor settings; the gear-like button exists only when given. */
  onOpenSettings?: () => void
  headingLevel?: 2 | 3
  /**
   * Its screen is hidden while another one shows: announce nothing (its live region sits on
   * <body>, outside the hidden screen), and repeat nothing of it when the screen shows again.
   */
  quiet?: boolean
  /**
   * The help shows to the viewer alone (default): the card says "Só você vê". False between two
   * friends who turned the curtain off: the help shows on the screen in front of both.
   */
  helpIsPrivate?: boolean
  className?: string
}

export function MentorCard({
  view,
  actions,
  onOpenSettings,
  headingLevel = 2,
  quiet = false,
  helpIsPrivate = true,
  className,
}: MentorCardProps) {
  const titleId = useId()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const announcement = useMentorAnnouncement(view.enabled ? view.message : null, quiet)
  const rescue = useFocusRescue(() => titleRef.current)
  if (!view.enabled) return null

  const { message, engineStatus, thinking } = view
  const loading = engineStatus === 'loading'
  // While nothing is said yet, "Preparando o mentor…" is the card's body; otherwise a status.
  const status = loading && message ? STATUS_PREPARING : thinking && !loading ? STATUS_THINKING : null
  const Heading = headingLevel === 3 ? 'h3' : 'h2'
  const tone = message?.tone ?? 'idle'

  return (
    <section
      className={className ? `mentor-card ${className}` : 'mentor-card'}
      data-tone={tone}
      data-busy={loading || thinking || undefined}
      aria-labelledby={titleId}
      {...rescue}
    >
      {/* One sweep of light along the top edge for every new message (none under reduced motion). */}
      <span key={objectKey(message)} className="mentor-card-light" aria-hidden="true" />
      <header className="mentor-card-header">
        <MentorOrb tone={tone} busy={loading || thinking} />
        <div className="mentor-card-heading">
          <Heading ref={titleRef} id={titleId} tabIndex={-1} className="mentor-card-title">
            Seu mentor
          </Heading>
          <p className="mentor-card-sub">
            {helpIsPrivate && (
              <>
                <MentorIcon name="lock" size={12} className="mentor-card-lock" />
                <span>Só você vê</span>
              </>
            )}
            {helpIsPrivate && status && <span aria-hidden="true">·</span>}
            {status && <span className="mentor-card-status">{status}</span>}
            {/* Never an empty line: it keeps its height while "pensando…" comes and goes, so the
                title next to it stays put. */}
            {!helpIsPrivate && !status && <span aria-hidden="true">{'\u00a0'}</span>}
          </p>
        </div>
        {onOpenSettings && (
          <MentorIconButton
            icon="sliders"
            label="Ajustar meu mentor"
            variant="ghost"
            className="mentor-card-tool"
            onClick={onOpenSettings}
          />
        )}
        {message && (
          <IconButton
            icon="close"
            label="Dispensar mensagem"
            variant="ghost"
            className="mentor-card-tool"
            onClick={() => {
              // The button goes away with the message: the focus stays in the card.
              titleRef.current?.focus({ preventScroll: true })
              actions.dismissMessage()
            }}
          />
        )}
      </header>
      <div className="mentor-card-body">
        <MentorContent view={view} onHint={actions.requestHint} animate />
      </div>
      <LiveRegion announcement={announcement} />
    </section>
  )
}
