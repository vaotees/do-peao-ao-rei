/**
 * Mentor text whose glossary terms are accessible toggletips (src/coach/glossary.ts).
 * - Each term is a <button>; its description (aria-describedby) is the definition, so screen
 *   readers hear it as soon as the term gets focus.
 * - The visual bubble opens with a click, a tap, Enter or Space (it stays open), and also
 *   while the mouse hovers the term or keyboard focus is on it. Esc closes it (and only it:
 *   the dialog around it stays open); a tap elsewhere, leaving with the mouse or moving focus
 *   away closes it too.
 * - The bubble lives in a portal on <body> with fixed positioning, so no scrolling card or
 *   dialog clips it. Its z-index sits above dialogs and below the hot-seat curtain. While its
 *   term is out of sight (its screen hidden, as the game is while another screen shows, or
 *   scrolled out of its page or card), the bubble hides too, and comes back with the term.
 *
 * GlossaryText and GlossarySegments render inline content: wrap them in a <p> (or similar).
 * Each definition sits in a [hidden] span next to its term, so the paragraph's textContent
 * includes it (what people see and copy does not); tests can use visibleText() (testing.ts).
 * GlossaryChips shows the terms a message implies without spelling them out.
 */
import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react'
import { createPortal, flushSync } from 'react-dom'
import { GLOSSARY, type GlossaryEntry } from '../../coach/glossary'
import type { GlossaryTermId } from '../../coach/types'
import { placeBubble, type BubblePlacement } from './bubblePlacement'
import { splitGlossaryTerms, type GlossarySegment } from './glossaryMatch'
import './GlossaryText.css'

/** Grace period to move the mouse from the term onto its bubble. */
const HOVER_CLOSE_DELAY_MS = 120

export interface GlossaryTextProps {
  text: string
  terms: readonly GlossaryTermId[]
}

/** Inline text with its glossary terms as toggletips. */
export function GlossaryText({ text, terms }: GlossaryTextProps) {
  const { segments } = useMemo(() => splitGlossaryTerms(text, terms), [text, terms])
  return <GlossarySegments segments={segments} />
}

export function GlossarySegments({ segments }: { segments: readonly GlossarySegment[] }) {
  return (
    <>
      {segments.map((segment, index) =>
        segment.kind === 'text' ? (
          <Fragment key={index}>{segment.text}</Fragment>
        ) : (
          <GlossaryTerm key={index} id={segment.id}>
            {segment.text}
          </GlossaryTerm>
        ),
      )}
    </>
  )
}

export interface GlossaryChipsProps {
  terms: readonly GlossaryTermId[]
  /** Reserve the space but keep the chips invisible and out of reach (while text types in). */
  pending?: boolean
  className?: string
}

/** The terms a message implies but does not spell out ("En passant"), as small chips. */
export function GlossaryChips({ terms, pending = false, className }: GlossaryChipsProps) {
  if (terms.length === 0) return null
  return (
    <p
      className={className ? `glossary-chips ${className}` : 'glossary-chips'}
      data-pending={pending || undefined}
      aria-hidden={pending || undefined}
    >
      <span className="glossary-chips-label">Glossário:</span>
      {terms.map((id) => (
        <GlossaryTerm key={id} id={id} variant="chip">
          {GLOSSARY[id].term}
        </GlossaryTerm>
      ))}
    </p>
  )
}

export interface GlossaryTermProps {
  id: GlossaryTermId
  /** The word as written in the sentence ("pendurado", "Xeque-mate"). */
  children: ReactNode
  variant?: 'inline' | 'chip'
}

function isFocusVisible(element: Element): boolean {
  try {
    return element.matches(':focus-visible')
  } catch {
    return false
  }
}

export function GlossaryTerm({ id, children, variant = 'inline' }: GlossaryTermProps) {
  const entry = GLOSSARY[id]
  const descriptionId = useId()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const bubbleRef = useRef<HTMLSpanElement>(null)
  const hoverTimer = useRef<number | undefined>(undefined)
  const [pinned, setPinned] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [focusShown, setFocusShown] = useState(false)
  const open = pinned || hovered || focusShown

  const cancelHoverClose = useCallback(() => window.clearTimeout(hoverTimer.current), [])
  const scheduleHoverClose = useCallback(() => {
    window.clearTimeout(hoverTimer.current)
    hoverTimer.current = window.setTimeout(() => setHovered(false), HOVER_CLOSE_DELAY_MS)
  }, [])
  const closeAll = useCallback(() => {
    window.clearTimeout(hoverTimer.current)
    setPinned(false)
    setHovered(false)
    setFocusShown(false)
  }, [])

  useEffect(() => () => window.clearTimeout(hoverTimer.current), [])

  // A tap or click anywhere else closes the bubble (iOS never blurs a tapped button).
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (buttonRef.current?.contains(target) || bubbleRef.current?.contains(target)) return
      closeAll()
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [open, closeAll])

  if (!entry) return <>{children}</>

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={`glossary-term glossary-term--${variant}`}
        aria-describedby={descriptionId}
        aria-expanded={open}
        onClick={() => (pinned ? closeAll() : setPinned(true))}
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !open) return
          // Close only the bubble: the dialog or sheet around the text must not see this Esc.
          event.preventDefault()
          event.stopPropagation()
          closeAll()
        }}
        onFocus={(event) => {
          if (isFocusVisible(event.currentTarget)) setFocusShown(true)
        }}
        onBlur={closeAll}
        onPointerEnter={(event) => {
          if (event.pointerType !== 'mouse') return
          cancelHoverClose()
          setHovered(true)
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') scheduleHoverClose()
        }}
      >
        {children}
      </button>
      <span id={descriptionId} hidden>
        {`${entry.term}: ${entry.definition}`}
      </span>
      {open && (
        <GlossaryBubble
          anchorRef={buttonRef}
          bubbleRef={bubbleRef}
          entry={entry}
          onPointerEnter={cancelHoverClose}
          onPointerLeave={scheduleHoverClose}
          onClick={closeAll}
        />
      )}
    </>
  )
}

interface GlossaryBubbleProps {
  anchorRef: RefObject<HTMLElement | null>
  bubbleRef: RefObject<HTMLSpanElement | null>
  entry: GlossaryEntry
  onPointerEnter: () => void
  onPointerLeave: () => void
  onClick: () => void
}

/** False while `element` is out of sight: inside a [hidden] screen or not rendered (display: none). */
function isShown(element: Element): boolean {
  if (element.closest('[hidden]')) return false
  return typeof element.checkVisibility === 'function' ? element.checkVisibility() : true
}

/** `overflow` values that clip what goes past the box. */
const CLIPS = new Set(['auto', 'scroll', 'hidden', 'clip'])

/**
 * Whether the element is inside the visible part of the viewport and of every box that clips it
 * (a scrolling page or card): scrolled out of it, its bubble would point at nothing.
 */
function isInSight(element: Element): boolean {
  const box = element.getBoundingClientRect()
  let top = 0
  let left = 0
  let bottom = window.innerHeight
  let right = window.innerWidth
  for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(parent)
    if (!CLIPS.has(overflowX) && !CLIPS.has(overflowY)) continue
    const clip = parent.getBoundingClientRect()
    top = Math.max(top, clip.top)
    left = Math.max(left, clip.left)
    bottom = Math.min(bottom, clip.bottom)
    right = Math.min(right, clip.right)
  }
  return box.bottom >= top && box.top <= bottom && box.right >= left && box.left <= right
}

function samePlacement(a: BubblePlacement | null, b: BubblePlacement | null): boolean {
  if (!a || !b) return a === b
  return a.left === b.left && a.top === b.top && a.side === b.side && a.arrowLeft === b.arrowLeft
}

/** The visual bubble (the definition reaches assistive tech through aria-describedby). */
function GlossaryBubble({ anchorRef, bubbleRef, entry, onPointerEnter, onPointerLeave, onClick }: GlossaryBubbleProps) {
  const [placement, setPlacement] = useState<BubblePlacement | null>(null)

  useLayoutEffect(() => {
    const update = () => {
      const anchor = anchorRef.current
      const bubble = bubbleRef.current
      if (!anchor || !bubble) return
      // Its term went out of sight, with its screen (the game, while another screen shows) or
      // scrolled out of its page or card: the bubble waits unplaced, so hidden, and comes back
      // with the term.
      if (!isShown(anchor) || !isInSight(anchor)) {
        setPlacement(null)
        return
      }
      const a = anchor.getBoundingClientRect()
      const b = bubble.getBoundingClientRect()
      const next = placeBubble(
        { left: a.left, top: a.top, width: a.width, height: a.height },
        { width: b.width, height: b.height },
        { width: window.innerWidth, height: window.innerHeight },
      )
      setPlacement((previous) => (samePlacement(previous, next) ? previous : next))
    }
    update()
    let frame = 0
    const schedule = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(update)
    }
    window.addEventListener('scroll', schedule, true)
    window.addEventListener('resize', schedule)
    // The term can also move with no scroll or resize: its card plays its entrance again when the
    // game shows again. Measure once more when that ends.
    document.addEventListener('animationend', schedule, true)
    document.addEventListener('transitionend', schedule, true)
    // The term's box changes, or vanishes with its screen: then the bubble hides at once, before
    // the screen that replaces it paints.
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            const anchor = anchorRef.current
            if (anchor && !isShown(anchor)) flushSync(() => setPlacement(null))
            else schedule()
          })
    if (anchorRef.current) observer?.observe(anchorRef.current)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule, true)
      window.removeEventListener('resize', schedule)
      document.removeEventListener('animationend', schedule, true)
      document.removeEventListener('transitionend', schedule, true)
      observer?.disconnect()
    }
  }, [anchorRef, bubbleRef])

  if (typeof document === 'undefined') return null
  const style = {
    left: placement?.left ?? 0,
    top: placement?.top ?? 0,
    '--glossary-arrow-left': `${placement?.arrowLeft ?? 0}px`,
  } as CSSProperties
  return createPortal(
    <span
      ref={bubbleRef}
      className="glossary-bubble"
      data-side={placement?.side ?? 'above'}
      data-placed={placement ? 'true' : 'false'}
      style={style}
      aria-hidden="true"
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') onPointerEnter()
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === 'mouse') onPointerLeave()
      }}
      onClick={onClick}
    >
      <span className="glossary-bubble-term">{entry.term}</span>
      <span className="glossary-bubble-text">{entry.definition}</span>
    </span>,
    document.body,
  )
}
