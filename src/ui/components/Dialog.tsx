/**
 * Centered glass modal: optional media and eyebrow, a title, a one-line description, free
 * content and an actions row. Accessibility (focus trap, Esc, inert page) comes from ModalLayer.
 */
import { useId, type ReactNode, type RefObject } from 'react'
import { ModalLayer } from './ModalLayer'
import './Dialog.css'

export interface DialogProps {
  open: boolean
  onClose: () => void
  title: ReactNode
  description?: ReactNode
  /** Small uppercase label above the title. */
  eyebrow?: ReactNode
  /** Decorative visual shown above the title (hidden from assistive tech). */
  media?: ReactNode
  children?: ReactNode
  /** Buttons row at the bottom. */
  actions?: ReactNode
  role?: 'dialog' | 'alertdialog'
  dismissible?: boolean
  initialFocusRef?: RefObject<HTMLElement | null>
  finalFocusRef?: RefObject<HTMLElement | null>
  className?: string
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  eyebrow,
  media,
  children,
  actions,
  role,
  dismissible,
  initialFocusRef,
  finalFocusRef,
  className,
}: DialogProps) {
  const titleId = useId()
  const descriptionId = useId()
  return (
    <ModalLayer
      open={open}
      onClose={onClose}
      placement="center"
      role={role}
      labelledBy={titleId}
      describedBy={description ? descriptionId : undefined}
      dismissible={dismissible}
      initialFocusRef={initialFocusRef}
      finalFocusRef={finalFocusRef}
      panelClassName={className ? `dialog ${className}` : 'dialog'}
    >
      {media && (
        <div className="dialog-media" aria-hidden="true">
          {media}
        </div>
      )}
      {eyebrow && <p className="dialog-eyebrow">{eyebrow}</p>}
      <h2 id={titleId} className="dialog-title">
        {title}
      </h2>
      {description && (
        <p id={descriptionId} className="dialog-description">
          {description}
        </p>
      )}
      {children && <div className="dialog-body">{children}</div>}
      {actions && <div className="dialog-actions">{actions}</div>}
    </ModalLayer>
  )
}
