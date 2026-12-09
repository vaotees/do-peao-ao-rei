/**
 * The viewer's mentor settings during a game: MentorSettingsPanel in a bottom sheet (phones)
 * or a centered dialog (desktop). Changes apply at once (controlled); "Pronto" closes it.
 * In hot-seat games, pass the ACTIVE player's settings only.
 * Its title says "(só você vê)" only while that is true (`helpIsPrivate`): between two friends
 * who turned the curtain off it is just "Seu mentor", and the panel's note says that both see
 * the help of whoever is on turn instead of "Ninguém mais vê suas escolhas.".
 */
import type { RefObject } from 'react'
import type { MentorSettings } from '../../mentor/settings'
import { BottomSheet } from '../components/BottomSheet'
import { Dialog } from '../components/Dialog'
import { MentorSettingsPanel } from './MentorSettingsPanel'
import './MentorSettingsSheet.css'

export interface MentorSettingsSheetProps {
  open: boolean
  onClose: () => void
  value: MentorSettings
  onChange: (next: MentorSettings) => void
  /** 'sheet' on phones, 'dialog' on wide screens. */
  variant?: 'sheet' | 'dialog'
  finalFocusRef?: RefObject<HTMLElement | null>
  /**
   * The help shows to the viewer alone (default). False between two friends who turned the
   * curtain off: the help of whoever is on turn shows on the screen in front of both.
   */
  helpIsPrivate?: boolean
}

const PRIVATE_TITLE = (
  <>
    Seu mentor <span className="mentor-settings-private">(só você vê)</span>
  </>
)

export function MentorSettingsSheet({
  open,
  onClose,
  value,
  onChange,
  variant = 'sheet',
  finalFocusRef,
  helpIsPrivate = true,
}: MentorSettingsSheetProps) {
  const title = helpIsPrivate ? PRIVATE_TITLE : 'Seu mentor'
  const panel = <MentorSettingsPanel value={value} onChange={onChange} title={null} helpIsPrivate={helpIsPrivate} />
  const done = (
    <button type="button" className="btn btn-primary mentor-settings-done" onClick={onClose}>
      Pronto
    </button>
  )
  if (variant === 'dialog') {
    return (
      <Dialog
        open={open}
        onClose={onClose}
        title={title}
        finalFocusRef={finalFocusRef}
        className="mentor-settings-dialog"
        actions={done}
      >
        {panel}
      </Dialog>
    )
  }
  return (
    <BottomSheet open={open} onClose={onClose} title={title} finalFocusRef={finalFocusRef} className="mentor-settings-sheet">
      {panel}
      {done}
    </BottomSheet>
  )
}
