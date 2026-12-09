/**
 * The private mentor on phones. The game screen owns the thumb bar; these are its parts:
 * - MentorPeek: a compact bubble with the latest message, floating just above the action bar
 *   (render it right before the bar: it takes no room in the layout and grows upwards, over
 *   the status line and the own chip at most, never over the board). Tap or Enter opens the
 *   sheet; "×" hides it until the next message (the message stays in the sheet) and moves the
 *   keyboard focus to `dismissFocusRef` (the bar's "Mentor" button, which opens the same
 *   message). A new message replaces the bubble: the focus inside it moves to the new one (or to
 *   `dismissFocusRef` when no bubble is left). While the analysis engine loads it shows a small
 *   "Preparando o mentor…" pill instead; when the engine could not be prepared, the desktop
 *   card's calm line ("Não deu para preparar a análise agora…") the same way, so the halos and
 *   "Dica" that stop meanwhile do not stop without a word. That line takes two lines and covers
 *   the status line on short phones, so its "×" ("Dispensar aviso") hides it until the engine
 *   gets ready again, and moves the focus to `dismissFocusRef` as a message's does. Both belong
 *   to the viewer's own view (a viewer whose help needs no engine never sees them). It also
 *   announces new messages politely, so keep it mounted (with `suppressed`) while the sheet is
 *   open.
 * - MentorSheet: the full message in a bottom sheet, with "Por quê?", "Dica" and a way into
 *   the viewer's own settings. It says "Só você vê" only while that is true (`helpIsPrivate`):
 *   not between two friends who turned the curtain off. The bubble never claims privacy.
 * - MentorHintButton / MentorButton (MentorButtons.tsx): "Dica" and "Mentor" for the bar.
 * Nothing renders when every help is off (view.enabled false).
 */
import { useRef, useState, type RefObject } from 'react'
import type { MentorMessage } from '../../coach/types'
import type { MentorActions, MentorView } from '../../mentor/types'
import { BottomSheet } from '../components/BottomSheet'
import { Icon } from '../components/Icon'
import { IconButton } from '../components/IconButton'
import { LiveRegion } from '../components/LiveRegion'
import { MentorContent, MentorOrb } from './MentorContent'
import { MentorIcon } from './MentorIcon'
import { STATUS_ERROR, STATUS_PREPARING, STATUS_THINKING } from './mentorText'
import { objectKey } from './messageKey'
import { useFocusRescue } from './useFocusRescue'
import { useMentorAnnouncement } from './useMentorAnnouncement'
import './MentorPhone.css'

export interface MentorPeekProps {
  view: MentorView
  /** Tap or Enter on the bubble: open the mentor sheet. */
  onExpand: () => void
  /** Hides the bubble (while the mentor sheet is open, for instance); announcements go on. */
  suppressed?: boolean
  /** Where the keyboard focus goes when the bubble goes away under it ("×", for instance). */
  dismissFocusRef?: RefObject<HTMLElement | null>
  /**
   * Its screen is hidden while another one shows: announce nothing (its live region sits on
   * <body>, outside the hidden screen), and repeat nothing of it when the screen shows again.
   */
  quiet?: boolean
  className?: string
}

export function MentorPeek({ view, onExpand, suppressed = false, dismissFocusRef, quiet = false, className }: MentorPeekProps) {
  const announcement = useMentorAnnouncement(view.enabled ? view.message : null, quiet)
  // "×" hides this message only; the next one shows up again.
  const [dismissed, setDismissed] = useState<MentorMessage | null>(null)
  // "×" on the analysis error hides it until the engine gets ready again. Not on every change of
  // status: each turn tries again (error, loading, error), and the line would keep coming back.
  const [errorDismissed, setErrorDismissed] = useState(false)
  if (errorDismissed && view.engineStatus === 'ready') setErrorDismissed(false)
  const mainRef = useRef<HTMLButtonElement>(null)
  const rescue = useFocusRescue(() => mainRef.current ?? dismissFocusRef?.current)
  if (!view.enabled) return null

  const { message } = view
  const showMessage = !suppressed && message !== null && message !== dismissed
  const showPreparing = !suppressed && message === null && view.engineStatus === 'loading'
  const showError = !suppressed && !errorDismissed && message === null && view.engineStatus === 'error'

  return (
    <>
      <div className={className ? `mentor-peek-anchor ${className}` : 'mentor-peek-anchor'} {...rescue}>
        {showMessage && (
          <div key={objectKey(message)} className="mentor-peek" data-tone={message.tone}>
            <button ref={mainRef} type="button" className="mentor-peek-main" aria-haspopup="dialog" onClick={onExpand}>
              <MentorOrb tone={message.tone} size="sm" busy={view.thinking} />
              <span className="mentor-peek-text">
                <span className="visually-hidden">Abrir o mentor:</span> {message.text}
              </span>
              <Icon name="chevron-down" size={18} className="mentor-peek-chevron" />
            </button>
            <IconButton
              icon="close"
              label="Dispensar mensagem"
              variant="ghost"
              className="mentor-peek-close"
              onClick={() => {
                dismissFocusRef?.current?.focus({ preventScroll: true })
                setDismissed(message)
              }}
            />
          </div>
        )}
        {showPreparing && (
          <div className="mentor-peek mentor-peek--status" data-tone="info">
            <MentorOrb tone="idle" size="sm" busy />
            <span className="mentor-peek-status-text">{STATUS_PREPARING}</span>
          </div>
        )}
        {showError && (
          <div className="mentor-peek mentor-peek--status mentor-peek--error" data-tone="info">
            <MentorOrb tone="idle" size="sm" />
            <span className="mentor-peek-status-text">{STATUS_ERROR}</span>
            <IconButton
              icon="close"
              label="Dispensar aviso"
              variant="ghost"
              className="mentor-peek-close"
              onClick={() => {
                dismissFocusRef?.current?.focus({ preventScroll: true })
                setErrorDismissed(true)
              }}
            />
          </div>
        )}
      </div>
      <LiveRegion announcement={announcement} />
    </>
  )
}

export interface MentorSheetProps {
  open: boolean
  onClose: () => void
  view: MentorView
  actions: Pick<MentorActions, 'requestHint'>
  /** Opens the viewer's own mentor settings ("Ajustar meu mentor"); the button exists only when given. */
  onOpenSettings?: () => void
  finalFocusRef?: RefObject<HTMLElement | null>
  /**
   * The help shows to the viewer alone (default): the sheet says "Só você vê". False between two
   * friends who turned the curtain off: the help shows on the screen in front of both.
   */
  helpIsPrivate?: boolean
}

export function MentorSheet({
  open,
  onClose,
  view,
  actions,
  onOpenSettings,
  finalFocusRef,
  helpIsPrivate = true,
}: MentorSheetProps) {
  const { message, engineStatus, thinking } = view
  const loading = engineStatus === 'loading'
  const status = loading && message ? STATUS_PREPARING : thinking && !loading ? STATUS_THINKING : null

  // The hint is an arrow on the board: close the sheet so it can be seen.
  function requestHint() {
    actions.requestHint()
    onClose()
  }

  return (
    <BottomSheet
      open={open && view.enabled}
      onClose={onClose}
      title="Seu mentor"
      finalFocusRef={finalFocusRef}
      className="mentor-sheet"
    >
      <p className="mentor-sheet-private">
        {helpIsPrivate && (
          <>
            <MentorIcon name="lock" size={12} />
            <span>Só você vê</span>
          </>
        )}
        {helpIsPrivate && status && <span aria-hidden="true">·</span>}
        {status && <span className="mentor-sheet-status">{status}</span>}
        {/* Never an empty line: the message under it stays put while "pensando…" comes and goes. */}
        {!helpIsPrivate && !status && <span aria-hidden="true">{'\u00a0'}</span>}
      </p>
      <div className="mentor-sheet-message" data-tone={message?.tone ?? 'idle'}>
        <MentorOrb tone={message?.tone ?? 'idle'} busy={loading || thinking} />
        <MentorContent view={view} onHint={requestHint} />
      </div>
      {onOpenSettings && (
        <button type="button" className="mentor-sheet-settings" onClick={onOpenSettings}>
          <MentorIcon name="sliders" className="mentor-sheet-settings-icon" />
          <span className="mentor-sheet-settings-label">Ajustar meu mentor</span>
          <Icon name="chevron-down" size={18} className="mentor-sheet-settings-chevron" />
        </button>
      )}
    </BottomSheet>
  )
}
