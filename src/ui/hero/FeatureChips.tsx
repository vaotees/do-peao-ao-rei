/**
 * The home screen's three chips, Semáforo · Radar · Mentor: each with a tiny visual of the
 * mentor's light and a one-line explanation that shows on hover, keyboard focus or tap.
 *
 * Accessibility: every chip is a button described by its explanation (aria-describedby), so
 * screen readers read it on focus. The bubble follows WCAG 1.4.13: it stays while the pointer
 * moves onto it, Esc closes it, and a tap elsewhere closes it on touch screens.
 * Mouse: hover shows it. Keyboard: focus shows it. Touch or pen: a tap shows it, a second tap
 * (or a tap anywhere else) hides it.
 *
 * Placement: the bubble opens under the chips, over the page, so nothing moves when it opens or
 * closes. It spans its nearest positioned ancestor: the chips themselves, or a wider row that the
 * page puts around them (the home screen's row with "Sobre"). The page keeps every other control
 * out from under it. When a tap, a click or the keyboard opens it below the visible part of the
 * screen (short screens), the screen scrolls just enough to show all of it; a mouse hover never
 * scrolls.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import { prefersReducedMotion } from '../components/useMediaQuery'
import './FeatureChips.css'

export type FeatureChipId = 'semaforo' | 'radar' | 'mentor'

export interface FeatureChip {
  id: FeatureChipId
  label: string
  explanation: string
}

const FEATURE_CHIPS: readonly FeatureChip[] = [
  {
    id: 'semaforo',
    label: 'Semáforo',
    explanation: 'As casas acendem em verde, laranja ou vermelho antes de você jogar.',
  },
  {
    id: 'radar',
    label: 'Radar',
    // Only captures that win material get a ring (src/coach/radar.ts), as the Radar switch says.
    explanation: 'Anéis mostram suas peças em perigo e as peças que você pode ganhar.',
  },
  {
    id: 'mentor',
    label: 'Mentor',
    explanation: 'Avisa antes do erro e explica cada lance em português simples.',
  },
]

export interface FeatureChipsProps {
  className?: string
}

/**
 * A focus that arrives this soon after a pointer is released came with that press (touch
 * browsers focus the button after pointerup), so the click decides instead of the focus.
 */
const FOCUS_AFTER_PRESS_MS = 800

/** Scrolls just enough to show the whole bubble; nothing happens when it already shows. */
function revealTip(tip: HTMLElement | undefined) {
  if (!tip || tip.hidden || typeof tip.scrollIntoView !== 'function') return
  tip.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
}

export function FeatureChips({ className }: FeatureChipsProps) {
  const [open, setOpen] = useState<FeatureChipId | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const chipRefs = useRef(new Map<FeatureChipId, HTMLButtonElement>())
  const tipRefs = useRef(new Map<FeatureChipId, HTMLParagraphElement>())
  /** Pointer type of the last press, whether it is under way, and when it ended. */
  const press = useRef({ type: 'mouse', down: false, endedAt: Number.NEGATIVE_INFINITY })
  /** The bubble about to open came from a tap, a click or the keyboard: make sure it shows. */
  const revealNext = useRef(false)
  /** Height of the room kept under the chips (FeatureChips.css, .feature-chips::after). */
  const room = useRef(0)
  const baseId = useId()
  const tipId = (id: FeatureChipId) => `${baseId}-${id}`

  // The bubble's caret points at the open chip (chips wrap on narrow screens, and the bubble may
  // be wider than the chips, so measure both). The room under the chips grows to hold the bubble
  // and stays when it closes. Then a bubble opened on purpose is shown whole.
  useLayoutEffect(() => {
    const root = rootRef.current
    const chip = open ? chipRefs.current.get(open) : undefined
    const tip = open ? tipRefs.current.get(open) : undefined
    if (!root || !chip || !tip) return
    const chipBox = chip.getBoundingClientRect()
    const tipBox = tip.getBoundingClientRect()
    tip.style.setProperty('--chips-caret-x', `${Math.round(chipBox.left + chipBox.width / 2 - tipBox.left)}px`)
    const needed = tip.offsetHeight + (parseFloat(getComputedStyle(tip).scrollMarginBottom) || 0)
    if (needed > room.current) {
      room.current = needed
      root.style.setProperty('--chips-room', `${Math.ceil(needed)}px`)
    }
    if (revealNext.current) {
      revealNext.current = false
      revealTip(tip)
    }
  }, [open])

  /** Opens the explanation of `id`; with `reveal` (tap, click, keyboard), also brings it into view. */
  const openTip = (id: FeatureChipId, reveal: boolean) => {
    if (open === id) {
      if (reveal) revealTip(tipRefs.current.get(id))
      return
    }
    revealNext.current = reveal
    setOpen(id)
  }

  // A press released outside the chip never reaches its pointerup: end it anywhere.
  useEffect(() => {
    const endPress = () => {
      if (!press.current.down) return
      press.current.down = false
      press.current.endedAt = performance.now()
    }
    window.addEventListener('pointerup', endPress)
    window.addEventListener('pointercancel', endPress)
    return () => {
      window.removeEventListener('pointerup', endPress)
      window.removeEventListener('pointercancel', endPress)
    }
  }, [])

  // While a bubble is open: Esc closes it, and so does a press anywhere outside the chips.
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(null)
    }
    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(null)
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [open])

  const onChipClick = (id: FeatureChipId) => (event: MouseEvent<HTMLButtonElement>) => {
    // detail is 0 for keyboard clicks (Enter, Space): the bubble is already open from focus.
    const tapped = event.detail > 0 && press.current.type !== 'mouse'
    if (tapped && open === id) setOpen(null)
    else openTip(id, true)
  }

  return (
    <div
      ref={rootRef}
      className={className ? `feature-chips ${className}` : 'feature-chips'}
      onPointerLeave={(event: PointerEvent) => {
        if (event.pointerType === 'mouse') setOpen(null)
      }}
    >
      {/* The chips are extras: Xadrezverso is a chess game first, and the mentor is optional. */}
      <p className="eyebrow feature-chips-title" id={titleId}>
        Ajuda opcional
      </p>
      <ul className="feature-chips-list" aria-labelledby={titleId}>
        {FEATURE_CHIPS.map((chip) => (
          <li key={chip.id} className="feature-chips-item">
            <button
              ref={(element) => {
                if (element) chipRefs.current.set(chip.id, element)
                else chipRefs.current.delete(chip.id)
              }}
              type="button"
              className="feature-chip"
              aria-describedby={tipId(chip.id)}
              data-open={open === chip.id || undefined}
              onPointerDown={(event) => {
                press.current = { type: event.pointerType, down: true, endedAt: Number.NEGATIVE_INFINITY }
              }}
              onPointerEnter={(event) => {
                if (event.pointerType === 'mouse') openTip(chip.id, false)
              }}
              onFocus={() => {
                // A press also focuses the button (mouse: while down; touch: right after the
                // finger lifts): let the click decide, so a tap toggles the bubble.
                const fromPress =
                  press.current.down || performance.now() - press.current.endedAt < FOCUS_AFTER_PRESS_MS
                if (!fromPress) openTip(chip.id, true)
              }}
              onBlur={() => setOpen((current) => (current === chip.id ? null : current))}
              onClick={onChipClick(chip.id)}
            >
              <ChipVisual id={chip.id} />
              <span className="feature-chip-label">{chip.label}</span>
            </button>
          </li>
        ))}
      </ul>
      {FEATURE_CHIPS.map((chip) => (
        <p
          key={chip.id}
          ref={(element) => {
            if (element) tipRefs.current.set(chip.id, element)
            else tipRefs.current.delete(chip.id)
          }}
          id={tipId(chip.id)}
          role="tooltip"
          className="feature-chip-tip"
          hidden={open !== chip.id}
        >
          {chip.explanation}
        </p>
      ))}
    </div>
  )
}

/** Tiny decorative visual of each feature, drawn with the mentor's colors of light. */
function ChipVisual({ id }: { id: FeatureChipId }) {
  if (id === 'semaforo') {
    return (
      <span className="chip-visual chip-visual--semaforo" aria-hidden="true">
        <i className="chip-light chip-light--good" />
        <i className="chip-light chip-light--ok" />
        <i className="chip-light chip-light--bad" />
      </span>
    )
  }
  if (id === 'radar') {
    return (
      <span className="chip-visual chip-visual--radar" aria-hidden="true">
        <i className="chip-radar-ring" />
        <i className="chip-radar-pulse" />
      </span>
    )
  }
  return (
    <span className="chip-visual chip-visual--mentor" aria-hidden="true">
      <i className="chip-dot" />
      <i className="chip-dot" />
      <i className="chip-dot" />
    </span>
  )
}
