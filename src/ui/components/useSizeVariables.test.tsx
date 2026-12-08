import { cleanup, render } from '@testing-library/react'
import { useRef } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useSizeVariables } from './useSizeVariables'

let size = { width: 375, height: 688 }
let notify: () => void = () => {}

function Box() {
  const ref = useRef<HTMLDivElement>(null)
  useSizeVariables(ref, '--box-w', '--box-h')
  return <div ref={ref} data-testid="box" />
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('useSizeVariables', () => {
  it('publishes the size, and keeps the last one while the element is hidden (0 × 0)', () => {
    // jsdom lays nothing out and has no ResizeObserver: stand-ins that let the test set the size.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() =>
      DOMRect.fromRect({ x: 0, y: 0, ...size }),
    )
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          notify = callback
        }
        observe() {}
        disconnect() {}
      },
    )
    const { getByTestId } = render(<Box />)
    const box = getByTestId('box')
    expect(box.style.getPropertyValue('--box-w')).toBe('375px')
    expect(box.style.getPropertyValue('--box-h')).toBe('688px')

    // Its screen hides: the size stays, so it shows again at once at the right size.
    size = { width: 0, height: 0 }
    notify()
    expect(box.style.getPropertyValue('--box-w')).toBe('375px')
    expect(box.style.getPropertyValue('--box-h')).toBe('688px')

    size = { width: 1280, height: 740.6 }
    notify()
    expect(box.style.getPropertyValue('--box-w')).toBe('1280px')
    expect(box.style.getPropertyValue('--box-h')).toBe('740px')
  })
})
