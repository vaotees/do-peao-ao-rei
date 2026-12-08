import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useRef, useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BottomSheet } from './BottomSheet'
import { Dialog } from './Dialog'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function Harness({ dismissible = true, onClose }: { dismissible?: boolean; onClose?: () => void }) {
  const [open, setOpen] = useState(false)
  const close = () => {
    onClose?.()
    setOpen(false)
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Abrir
      </button>
      <Dialog
        open={open}
        onClose={close}
        dismissible={dismissible}
        title="Título"
        description="Uma frase."
        actions={
          <>
            <button type="button">Primeiro</button>
            <button type="button" onClick={close}>
              Último
            </button>
          </>
        }
      />
    </>
  )
}

const tab = (shift = false) => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Tab', shiftKey: shift })

describe('Dialog', () => {
  it('is labelled by its title and description and moves focus inside', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
    const dialog = screen.getByRole('dialog', { name: 'Título' })
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(dialog.getAttribute('aria-describedby')).toBe(screen.getByText('Uma frase.').id)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Primeiro' }))
  })

  it('traps Tab and Shift+Tab inside', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
    const first = screen.getByRole('button', { name: 'Primeiro' })
    const last = screen.getByRole('button', { name: 'Último' })
    tab(true)
    expect(document.activeElement).toBe(last)
    tab()
    expect(document.activeElement).toBe(first)
  })

  it('makes the page behind it inert while open', () => {
    const { container } = render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
    expect(container.hasAttribute('inert')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Último' }))
    expect(container.hasAttribute('inert')).toBe(false)
  })

  it('closes with Esc and returns focus to the opener', () => {
    vi.useFakeTimers()
    const onClose = vi.fn()
    render(<Harness onClose={onClose} />)
    const opener = screen.getByRole('button', { name: 'Abrir' })
    opener.focus()
    fireEvent.click(opener)
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(opener)
    act(() => vi.runAllTimers())
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('when two open at once, the top one is usable and the other waits behind it', () => {
    function Pair() {
      const [first, setFirst] = useState(true)
      const [second, setSecond] = useState(true)
      const closeButton = (name: string, close: () => void) => (
        <button type="button" onClick={close}>
          {name}
        </button>
      )
      return (
        <>
          <Dialog open={first} onClose={() => setFirst(false)} title="Primeiro" actions={closeButton('Fechar o primeiro', () => setFirst(false))} />
          <Dialog open={second} onClose={() => setSecond(false)} title="Segundo" actions={closeButton('Fechar o segundo', () => setSecond(false))} />
        </>
      )
    }
    const { container } = render(<Pair />)
    const isInert = (name: string) => screen.getByRole('dialog', { name }).closest('.modal-layer')?.hasAttribute('inert')
    expect(isInert('Segundo')).toBe(false)
    expect(isInert('Primeiro')).toBe(true)
    expect(container.hasAttribute('inert')).toBe(true)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Fechar o segundo' }))

    fireEvent.click(screen.getByRole('button', { name: 'Fechar o segundo' }))
    expect(isInert('Primeiro')).toBe(false)
    expect(container.hasAttribute('inert')).toBe(true)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Fechar o primeiro' }))

    fireEvent.click(screen.getByRole('button', { name: 'Fechar o primeiro' }))
    expect(container.hasAttribute('inert')).toBe(false)
  })

  it('returns focus to the opener when the final focus target has left the page', () => {
    vi.useFakeTimers()
    const gone = document.createElement('button')
    function GoneTarget() {
      const [open, setOpen] = useState(false)
      const finalFocusRef = useRef<HTMLElement | null>(gone)
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Abrir
          </button>
          <Dialog open={open} onClose={() => setOpen(false)} title="Título" finalFocusRef={finalFocusRef} />
        </>
      )
    }
    render(<GoneTarget />)
    const opener = screen.getByRole('button', { name: 'Abrir' })
    opener.focus()
    fireEvent.click(opener)
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(document.activeElement).toBe(opener)
  })

  it('ignores Esc when it is not dismissible', () => {
    const onClose = vi.fn()
    render(<Harness dismissible={false} onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeTruthy()
  })
})

describe('BottomSheet', () => {
  it('has a title, a close button and only the top modal reacts to Esc', () => {
    const closeSheet = vi.fn()
    const closeDialog = vi.fn()
    render(
      <>
        <BottomSheet open onClose={closeSheet} title="Menu">
          <button type="button">Item</button>
        </BottomSheet>
        <Dialog open onClose={closeDialog} title="Confirmar" />
      </>,
    )
    expect(screen.getByRole('dialog', { name: 'Menu' })).toBeTruthy()
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    expect(closeDialog).toHaveBeenCalledTimes(1)
    expect(closeSheet).not.toHaveBeenCalled()
  })

  it('closes from its "Fechar" button', () => {
    const onClose = vi.fn()
    render(
      <BottomSheet open onClose={onClose} title="Menu">
        <p>Conteúdo</p>
      </BottomSheet>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  describe('swipe down on the header', () => {
    const touch = { pointerId: 3, isPrimary: true, button: 0, pointerType: 'touch' }

    function renderSheet() {
      const onClose = vi.fn()
      render(
        <BottomSheet open onClose={onClose} title="Menu">
          <p>Conteúdo</p>
        </BottomSheet>,
      )
      return {
        onClose,
        header: screen.getByRole('heading', { name: 'Menu' }),
        panel: screen.getByRole('dialog', { name: 'Menu' }),
      }
    }

    it('closes the sheet after a long swipe, the panel following the finger', () => {
      const { onClose, header, panel } = renderSheet()
      fireEvent.pointerDown(header, { ...touch, clientY: 100 })
      fireEvent.pointerMove(header, { ...touch, clientY: 160 })
      expect(panel.style.transform).toBe('translateY(60px)')
      fireEvent.pointerMove(header, { ...touch, clientY: 300 })
      fireEvent.pointerUp(header, { ...touch, clientY: 300 })
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('glides back after a short swipe or a cancelled one', () => {
      const { onClose, header, panel } = renderSheet()
      fireEvent.pointerDown(header, { ...touch, clientY: 100 })
      fireEvent.pointerMove(header, { ...touch, clientY: 115 })
      expect(panel.style.transform).toBe('translateY(15px)')
      fireEvent.pointerUp(header, { ...touch, clientY: 115 })
      expect(panel.style.transform).toBe('')

      fireEvent.pointerDown(header, { ...touch, clientY: 100 })
      fireEvent.pointerMove(header, { ...touch, clientY: 300 })
      fireEvent.pointerCancel(header, { ...touch, clientY: 300 })
      expect(panel.style.transform).toBe('')
      expect(onClose).not.toHaveBeenCalled()
    })

    it('closes after a quick flick, but not after the same short swipe done slowly', () => {
      vi.useFakeTimers() // event.timeStamp follows the mocked clock
      const { onClose, header, panel } = renderSheet()
      // A 400px tall sheet: a slow release must pass 120px to close it.
      vi.spyOn(panel, 'getBoundingClientRect').mockReturnValue({ height: 400 } as DOMRect)
      const swipe40px = (stepMs: number) => {
        fireEvent.pointerDown(header, { ...touch, clientY: 100 })
        vi.advanceTimersByTime(stepMs)
        fireEvent.pointerMove(header, { ...touch, clientY: 120 })
        vi.advanceTimersByTime(stepMs)
        fireEvent.pointerMove(header, { ...touch, clientY: 140 })
        fireEvent.pointerUp(header, { ...touch, clientY: 140 })
      }
      swipe40px(100)
      expect(onClose).not.toHaveBeenCalled()
      expect(panel.style.transform).toBe('')
      swipe40px(10)
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('ignores a mouse that hovers over the header after a release it never saw', () => {
      const { onClose, header, panel } = renderSheet()
      const mouse = { pointerId: 1, isPrimary: true, button: 0, pointerType: 'mouse' }
      fireEvent.pointerDown(header, { ...mouse, buttons: 1, clientY: 100 })
      // The button went up off the header; the mouse comes back with no button pressed.
      fireEvent.pointerMove(header, { ...mouse, buttons: 0, clientY: 300 })
      expect(panel.style.transform).toBe('')
      fireEvent.pointerUp(header, { ...mouse, buttons: 0, clientY: 300 })
      expect(onClose).not.toHaveBeenCalled()
    })

    it('leaves taps and upward drags alone', () => {
      const { onClose, header, panel } = renderSheet()
      fireEvent.pointerDown(header, { ...touch, clientY: 100 })
      fireEvent.pointerMove(header, { ...touch, clientY: 103 })
      fireEvent.pointerMove(header, { ...touch, clientY: 20 })
      fireEvent.pointerUp(header, { ...touch, clientY: 20 })
      expect(panel.style.transform).toBe('')
      expect(onClose).not.toHaveBeenCalled()
    })
  })
})
