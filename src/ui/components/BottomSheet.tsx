/**
 * Glass sheet that rises from the bottom edge (mobile menu; later the mentor on phones).
 * Close with the "Fechar" button, Esc, a tap on the scrim or a swipe down on the handle or the
 * header. Built on ModalLayer.
 */
import { useId, type ReactNode, type RefObject } from 'react'
import { IconButton } from './IconButton'
import { ModalLayer } from './ModalLayer'
import { useSwipeToClose } from './useSwipeToClose'
import './BottomSheet.css'

export interface BottomSheetProps {
  open: boolean
  onClose: () => void
  title: ReactNode
  /** Keep the title for assistive tech only. */
  hideTitle?: boolean
  children: ReactNode
  initialFocusRef?: RefObject<HTMLElement | null>
  finalFocusRef?: RefObject<HTMLElement | null>
  className?: string
}

export function BottomSheet({
  open,
  onClose,
  title,
  hideTitle = false,
  children,
  initialFocusRef,
  finalFocusRef,
  className,
}: BottomSheetProps) {
  const titleId = useId()
  const swipe = useSwipeToClose(onClose)
  return (
    <ModalLayer
      open={open}
      onClose={onClose}
      placement="bottom"
      labelledBy={titleId}
      initialFocusRef={initialFocusRef}
      finalFocusRef={finalFocusRef}
      panelClassName={className ? `sheet ${className}` : 'sheet'}
    >
      <div className="sheet-grip" {...swipe}>
        <div className="sheet-handle" aria-hidden="true" />
        <div className="sheet-header">
          <h2 id={titleId} className={hideTitle ? 'visually-hidden' : 'sheet-title'}>
            {title}
          </h2>
          <IconButton icon="close" label="Fechar" variant="ghost" className="sheet-close" onClick={onClose} />
        </div>
      </div>
      <div className="sheet-body">{children}</div>
    </ModalLayer>
  )
}
