/**
 * The mentor's warning before a risky move: "Cuidado com esse lance", the reason (built by the
 * explainer from engine facts, with glossary terms), an optional "Por quê?" (what the engine
 * expects to happen, in words), and two choices: "Escolher outro lance" (focused first, the safe choice) and "Jogar mesmo
 * assim". Esc and a tap outside mean "Escolher outro lance".
 * Exists only while there is a pending warning (the viewer's "Avisos" feature is on).
 */
import { useId, useRef, useState, type RefObject } from 'react'
import type { PendingWarning } from '../../mentor/types'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icon'
import { GlossaryChips, GlossarySegments, GlossaryText } from './GlossaryText'
import { splitGlossaryTerms } from './glossaryMatch'
import { MentorIcon } from './MentorIcon'
import './mentorTone.css'
import './MentorContent.css'
import './WarningDialog.css'

export interface WarningDialogProps {
  /** The pending warning; null closes the dialog. */
  warning: PendingWarning | null
  /** true = "Jogar mesmo assim"; false = "Escolher outro lance" (also Esc and a tap outside). */
  onResolve: (playAnyway: boolean) => void
  /** Where the focus goes when it closes (default: the element focused before it opened). */
  finalFocusRef?: RefObject<HTMLElement | null>
}

export function WarningDialog({ warning, onResolve, finalFocusRef }: WarningDialogProps) {
  const chooseAnotherRef = useRef<HTMLButtonElement>(null)
  const whyId = useId()
  // Keep the last warning on screen while the closing animation plays.
  const [shown, setShown] = useState(warning)
  if (warning && warning !== shown) setShown(warning)
  const [whyFor, setWhyFor] = useState<PendingWarning | null>(null)
  // Each warning is answered once, even after a double tap.
  const answered = useRef<PendingWarning | null>(null)

  if (!shown) return null
  const { message } = shown
  const { segments, unmatched } = splitGlossaryTerms(message.text, message.terms)
  const whyOpen = whyFor === shown

  function resolve(playAnyway: boolean) {
    if (!warning || answered.current === warning) return
    answered.current = warning
    onResolve(playAnyway)
  }

  return (
    <Dialog
      open={warning !== null}
      onClose={() => resolve(false)}
      role="alertdialog"
      className="mentor-warning"
      eyebrow={
        <>
          <MentorIcon name="lock" size={12} className="mentor-warning-lock" />
          Aviso do seu mentor
        </>
      }
      title="Cuidado com esse lance"
      description={<GlossarySegments segments={segments} />}
      media={
        <span className="mentor-warning-emblem mentor-tone" data-tone={message.tone === 'danger' ? 'danger' : 'warning'}>
          <MentorIcon name="alert" size={34} />
        </span>
      }
      initialFocusRef={chooseAnotherRef}
      finalFocusRef={finalFocusRef}
      actions={
        <>
          <button ref={chooseAnotherRef} type="button" className="btn btn-primary" onClick={() => resolve(false)}>
            Escolher outro lance
          </button>
          <button type="button" className="btn" onClick={() => resolve(true)}>
            Jogar mesmo assim
          </button>
        </>
      }
    >
      {(unmatched.length > 0 || message.why) && (
        <div className="mentor-warning-extra">
          <GlossaryChips terms={unmatched} className="mentor-warning-chips" />
          {message.why && (
            <>
              <button
                type="button"
                className="btn btn-ghost mentor-action mentor-why-toggle"
                aria-expanded={whyOpen}
                aria-controls={whyId}
                onClick={() => setWhyFor(whyOpen ? null : shown)}
              >
                Por quê?
                <Icon name="chevron-down" size={18} className="mentor-why-chevron" />
              </button>
              <div id={whyId} className="mentor-why mentor-tone" data-tone={message.tone} hidden={!whyOpen}>
                <p>
                  <GlossaryText text={message.why} terms={message.terms} />
                </p>
              </div>
            </>
          )}
        </div>
      )}
    </Dialog>
  )
}
