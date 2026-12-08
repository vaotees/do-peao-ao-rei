/**
 * The viewer's mentor settings during a game: MentorSettingsPanel in a bottom sheet (phones)
 * or a centered dialog (desktop). Changes apply at once (controlled); "Pronto" closes it.
 * In hot-seat games, pass the ACTIVE player's settings only.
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
}

const TITLE = (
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
}: MentorSettingsSheetProps) {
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
        title={TITLE}
        finalFocusRef={finalFocusRef}
        className="mentor-settings-dialog"
        actions={done}
      >
        <MentorSettingsPanel value={value} onChange={onChange} title={null} />
      </Dialog>
    )
  }
  return (
    <BottomSheet open={open} onClose={onClose} title={TITLE} finalFocusRef={finalFocusRef} className="mentor-settings-sheet">
      <MentorSettingsPanel value={value} onChange={onChange} title={null} />
      {done}
    </BottomSheet>
  )
}
