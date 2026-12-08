/**
 * Base layer for every modal surface (Dialog, BottomSheet; later the mentor sheet and the
 * curtain). Renders in a portal on <body> with a scrim and takes care of accessibility:
 * - role="dialog" + aria-modal, labelled by the caller's title;
 * - focus moves inside on open, Tab / Shift+Tab stay inside (focus trap), focus returns to the
 *   element that opened it (or `finalFocusRef`) on close;
 * - Esc and a click on the scrim close it (unless `dismissible` is false);
 * - the rest of the page becomes `inert` while it is open (nested modals are supported: only the
 *   top one reacts to the keyboard, and only it is usable, even when several open at once).
 *   Live regions ([aria-live]) stay outside the inert area so announcements keep working.
 */
import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { getFocusableElements, trapTabKey } from './focus'
import { usePresence } from './usePresence'
import './ModalLayer.css'

export interface ModalLayerProps {
  open: boolean
  /** Esc, scrim click or an explicit close button. */
  onClose: () => void
  placement: 'center' | 'bottom'
  role?: 'dialog' | 'alertdialog'
  labelledBy?: string
  describedBy?: string
  /** Element focused when the modal opens (default: first focusable element). */
  initialFocusRef?: RefObject<HTMLElement | null>
  /** Element focused when the modal closes (default: the element focused before opening). */
  finalFocusRef?: RefObject<HTMLElement | null>
  /** When false, Esc and the scrim do nothing (the user must pick an action). */
  dismissible?: boolean
  panelClassName?: string
  children: ReactNode
}

/** Open modals, bottom to top: only the top one handles Esc and Tab. */
const modalStack: symbol[] = []

export function ModalLayer(props: ModalLayerProps) {
  const phase = usePresence(props.open)
  if (phase === 'closed' || typeof document === 'undefined') return null
  return createPortal(<ModalLayerContent {...props} closing={phase === 'closing'} />, document.body)
}

function ModalLayerContent({
  onClose,
  placement,
  role = 'dialog',
  labelledBy,
  describedBy,
  initialFocusRef,
  finalFocusRef,
  dismissible = true,
  panelClassName,
  children,
  closing,
}: ModalLayerProps & { closing: boolean }) {
  const layerRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const latest = useRef({ onClose, dismissible })
  useLayoutEffect(() => {
    latest.current = { onClose, dismissible }
  })

  useEffect(() => {
    if (closing) return
    const layer = layerRef.current
    const panel = panelRef.current
    if (!layer || !panel) return

    const token = Symbol('modal')
    modalStack.push(token)
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null

    // Everything else on the page becomes inert while the modal is open. Two modals that open in
    // the same commit each find the other already on the page: the newest one (the top of the
    // stack) must stay usable, so it undoes what the other did to it, and the other one waits,
    // inert, until the top one closes.
    layer.removeAttribute('inert')
    const madeInert: Element[] = []
    for (const element of Array.from(document.body.children)) {
      if (element === layer || element.tagName === 'SCRIPT') continue
      if (element.hasAttribute('inert') || element.hasAttribute('aria-live')) continue
      element.setAttribute('inert', '')
      madeInert.push(element)
    }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const initial = initialFocusRef?.current ?? getFocusableElements(panel)[0] ?? panel
    initial.focus({ preventScroll: true })

    const onKeyDown = (event: KeyboardEvent) => {
      if (modalStack[modalStack.length - 1] !== token) return
      if (event.key === 'Escape') {
        if (!latest.current.dismissible) return
        event.preventDefault()
        latest.current.onClose()
      } else if (event.key === 'Tab') {
        trapTabKey(event, panel)
      }
    }
    document.addEventListener('keydown', onKeyDown)

    return () => {
      document.removeEventListener('keydown', onKeyDown)
      const index = modalStack.indexOf(token)
      if (index >= 0) modalStack.splice(index, 1)
      for (const element of madeInert) element.removeAttribute('inert')
      document.body.style.overflow = previousOverflow
      focusAfterClose(finalFocusRef, previouslyFocused)
    }
  }, [closing, initialFocusRef, finalFocusRef])

  return (
    <div ref={layerRef} className={`modal-layer modal-layer--${placement}`} data-state={closing ? 'closing' : 'open'}>
      <div
        className="modal-scrim"
        aria-hidden="true"
        onMouseDown={(event) => event.preventDefault()}
        onClick={dismissible ? onClose : undefined}
      />
      <div
        ref={panelRef}
        role={role}
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        tabIndex={-1}
        className={panelClassName ? `modal-panel ${panelClassName}` : 'modal-panel'}
      >
        {children}
      </div>
    </div>
  )
}

/**
 * Returns focus to `ref` (read at close time) or to the element focused before opening, whichever
 * can take it first: still on the page and not inert (a modal still open underneath keeps the
 * page inert, and browsers ignore focus() on an inert element).
 */
function focusAfterClose(ref: RefObject<HTMLElement | null> | undefined, fallback: HTMLElement | null) {
  const target = [ref?.current, fallback].find((element) => element?.isConnected && !element.closest('[inert]'))
  target?.focus({ preventScroll: true })
}
