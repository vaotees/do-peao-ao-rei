/**
 * Where a glossary bubble goes: above its term when it fits (so it never hides the line being
 * read below), otherwise below, otherwise on the roomier side; always inside the viewport,
 * with the little arrow pointing at the term.
 */

export interface Box {
  left: number
  top: number
  width: number
  height: number
}

export interface Size {
  width: number
  height: number
}

export interface BubblePlacement {
  left: number
  top: number
  side: 'above' | 'below'
  /** Arrow position from the bubble's left edge (px). */
  arrowLeft: number
}

export interface PlacementOptions {
  /** Minimum distance from the viewport edges. */
  margin?: number
  /** Space between the term and the bubble. */
  gap?: number
  /** Keeps the arrow this far from the bubble's rounded corners. */
  arrowInset?: number
}

export function placeBubble(
  anchor: Box,
  bubble: Size,
  viewport: Size,
  { margin = 12, gap = 10, arrowInset = 18 }: PlacementOptions = {},
): BubblePlacement {
  const spaceAbove = anchor.top - margin
  const spaceBelow = viewport.height - (anchor.top + anchor.height) - margin
  const needed = bubble.height + gap
  const side: BubblePlacement['side'] =
    spaceAbove >= needed ? 'above' : spaceBelow >= needed ? 'below' : spaceAbove >= spaceBelow ? 'above' : 'below'
  const rawTop = side === 'above' ? anchor.top - gap - bubble.height : anchor.top + anchor.height + gap
  const top = Math.max(margin, Math.min(rawTop, viewport.height - margin - bubble.height))

  const center = anchor.left + anchor.width / 2
  const maxLeft = Math.max(margin, viewport.width - margin - bubble.width)
  const left = Math.max(margin, Math.min(center - bubble.width / 2, maxLeft))
  const arrowLeft = Math.max(arrowInset, Math.min(center - left, bubble.width - arrowInset))
  return { left, top, side, arrowLeft }
}
