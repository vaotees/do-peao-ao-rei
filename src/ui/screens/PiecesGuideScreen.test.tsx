import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GLOSSARY } from '../../coach/glossary'
import { visibleText } from '../mentor/testing'
import { PiecesGuideScreen } from './PiecesGuideScreen'

function mockReducedMotion(reduce: boolean) {
  window.matchMedia = vi.fn((query: string) => ({
    matches: reduce && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia
}

/** jsdom has no Web Animations: record what the mini-boards ask for, and on which element. */
function mockAnimate() {
  const created: {
    element: Element
    keyframes: Keyframe[]
    options: KeyframeAnimationOptions
    animation: Record<string, ReturnType<typeof vi.fn>>
  }[] = []
  const animate = vi.fn(function (this: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
    const animation = { play: vi.fn(), pause: vi.fn(), cancel: vi.fn() }
    created.push({ element: this, keyframes, options, animation })
    return animation as unknown as Animation
  })
  Object.defineProperty(Element.prototype, 'animate', { configurable: true, writable: true, value: animate })
  return { animate, created }
}

function setPageHidden(hidden: boolean) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') })
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

afterEach(() => {
  cleanup()
  Reflect.deleteProperty(window, 'matchMedia')
  Reflect.deleteProperty(Element.prototype, 'animate')
  Reflect.deleteProperty(document, 'visibilityState')
})

function renderGuide() {
  const props = { onBack: vi.fn(), onStart: vi.fn() }
  render(<PiecesGuideScreen {...props} />)
  return props
}

const card = (name: string) => screen.getByRole('region', { name })
const bubble = () => document.querySelector<HTMLElement>('.glossary-bubble')
const description = (button: HTMLElement) =>
  document.getElementById(button.getAttribute('aria-describedby') ?? '')?.textContent

describe('PiecesGuideScreen', () => {
  it('shows the six pieces, in order, named in full', () => {
    renderGuide()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Como as peças andam')
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
      'Rei',
      'Dama',
      'Torre',
      'Bispo',
      'Cavalo',
      'Peão',
    ])
  })

  it('gives every piece its value in points, and the King no price', () => {
    renderGuide()
    const valueOf = (name: string) => visibleText(card(name).querySelector('.guide-card-value'))
    expect(valueOf('Peão')).toBe('Valor 1 ponto')
    expect(valueOf('Cavalo')).toBe('Valor 3 pontos')
    expect(valueOf('Bispo')).toBe('Valor 3 pontos')
    expect(valueOf('Torre')).toBe('Valor 5 pontos')
    expect(valueOf('Dama')).toBe('Valor 9 pontos')
    // The King is never captured: the game ends at checkmate.
    expect(valueOf('Rei')).toBe('Valor não tem preço: se ele levar xeque-mate, a partida acaba')
  })

  it('has one golden tip per piece', () => {
    renderGuide()
    expect(screen.getAllByText('Dica de ouro')).toHaveLength(6)
    expect(visibleText(card('Cavalo').querySelector('.guide-card-tip-text'))).toBe(
      'No centro, ele alcança até 8 casas; no canto, só 2. Traga o Cavalo para perto do centro.',
    )
  })

  it('says the Rook needs a free path and when the Pawn can take two steps', () => {
    renderGuide()
    const movementOf = (name: string) => visibleText(card(name).querySelector('.guide-card-move'))
    expect(movementOf('Torre')).toBe(
      'Anda quantas casas quiser em linha reta: para a frente, para trás e para os lados, se o caminho estiver livre.',
    )
    expect(movementOf('Peão')).toBe(
      'Anda uma casa para a frente; se ainda não saiu do lugar, pode andar duas. Captura uma casa na diagonal, para a frente.',
    )
  })

  it('explains glossary terms with the mentor toggletips: roque, xeque-mate, centro', () => {
    renderGuide()
    const castling = within(card('Rei')).getByRole('button', { name: 'roque' })
    const mate = within(card('Rei')).getByRole('button', { name: 'xeque-mate' })
    const center = within(card('Cavalo')).getByRole('button', { name: 'centro' })
    // Screen readers hear the definition as soon as the term gets focus.
    expect(description(castling)).toBe(`Roque: ${GLOSSARY.roque.definition}`)
    expect(description(mate)).toBe(`Xeque-mate: ${GLOSSARY['xeque-mate'].definition}`)
    expect(description(center)).toBe(`Centro: ${GLOSSARY.centro.definition}`)
    // The sentence still reads whole.
    expect(visibleText(card('Rei').querySelector('.guide-card-tip-text'))).toBe(
      'Proteja o seu Rei antes de atacar. Fazer o roque cedo costuma deixá-lo seguro.',
    )
    // A click or tap opens the bubble; Esc closes it.
    expect(bubble()).toBeNull()
    fireEvent.click(castling)
    expect(castling.getAttribute('aria-expanded')).toBe('true')
    expect(bubble()?.textContent).toBe(`Roque${GLOSSARY.roque.definition}`)
    fireEvent.keyDown(castling, { key: 'Escape' })
    expect(bubble()).toBeNull()
  })

  it('tells about en passant on the Pawn card, with the same toggletip the mentor uses', () => {
    renderGuide()
    const tip = card('Peão').querySelector<HTMLElement>('.guide-card-tip-text')
    // Players who never turn the mentor on meet the capture that makes a Pawn vanish here.
    expect(visibleText(tip)).toBe(
      'Se um Peão chegar à última fileira, ele vira outra peça à sua escolha, quase sempre uma Dama. O Peão também tem uma captura especial: o en passant.',
    )
    const enPassant = within(tip!).getByRole('button', { name: 'en passant' })
    expect(description(enPassant)).toBe(`En passant: ${GLOSSARY['en-passant'].definition}`)
    fireEvent.click(enPassant)
    expect(enPassant.getAttribute('aria-expanded')).toBe('true')
    expect(bubble()?.textContent).toBe(`En passant${GLOSSARY['en-passant'].definition}`)
    fireEvent.keyDown(enPassant, { key: 'Escape' })
    expect(bubble()).toBeNull()
  })

  it('animates each mini-board, described in words for screen readers', () => {
    const { animate, created } = mockAnimate()
    renderGuide()
    const boards = screen.getAllByRole('img')
    expect(boards).toHaveLength(6)
    for (const board of boards) {
      expect(board.getAttribute('aria-label')).toMatch(/^Animação: /)
      expect(board.dataset.motion).toBe('animated')
    }
    expect(within(card('Rei')).getByRole('img').getAttribute('aria-label')).toBe(
      'Animação: o Rei, em d4, alcança as 8 casas ao seu redor. As casas acendem uma a uma, e o Rei vai até e5 e volta.',
    )
    expect(animate).toHaveBeenCalled()
    // Endless loops on transform and opacity only, all with one cycle per board.
    for (const { keyframes, options } of created) {
      expect(options.iterations).toBe(Infinity)
      for (const frame of keyframes) {
        const properties = Object.keys(frame).filter((key) => key !== 'offset' && key !== 'easing')
        for (const property of properties) expect(['transform', 'opacity']).toContain(property)
      }
    }
  })

  it('never glides the Pawn backward: it fades out on the target and reappears on e2', () => {
    const { created } = mockAnimate()
    renderGuide()
    const board = within(card('Peão')).getByRole('img')
    expect(board.getAttribute('aria-label')).toMatch(/e o Peão vai até e4; depois reaparece em e2 e captura em f3\.$/)
    const mover = board.querySelector('[data-mover]')
    const onMover = created.filter((entry) => entry.element === mover)
    const glide = onMover.find((entry) => entry.keyframes.some((frame) => 'transform' in frame))?.keyframes ?? []
    const fade = onMover.find((entry) => entry.keyframes.some((frame) => 'opacity' in frame))?.keyframes ?? []
    // translate(dx%, dy%): dy grows down the board, toward the Pawn's own side.
    const down = (frame: Keyframe) => Number(/^translate\(.+?, (-?[\d.]+)%\)$/.exec(String(frame.transform))?.[1])
    const unseenAt = (offset: Keyframe['offset']) => fade.some((frame) => frame.offset === offset && frame.opacity === 0)
    expect(glide.length).toBeGreaterThan(2)
    expect(glide.every((frame) => Number.isFinite(down(frame)))).toBe(true)
    glide.slice(1).forEach((frame, index) => {
      const before = glide[index]
      if (down(frame) <= down(before)) return
      // Down the board only in a jump (no time passes), while the Pawn is faded out.
      expect(frame.offset).toBe(before.offset)
      expect(unseenAt(frame.offset)).toBe(true)
    })
    // Faded out twice: after e4 and after the capture on f3.
    expect(fade.filter((frame) => frame.opacity === 0)).toHaveLength(2)
    // The other pieces glide back (going back is a move for them too): none of them fades.
    const fadingMovers = created.filter(
      ({ element, keyframes }) => element.matches('[data-mover]') && keyframes.some((frame) => 'opacity' in frame),
    )
    expect(fadingMovers.map(({ element }) => element)).toEqual([mover])
  })

  it('pauses the animations while the tab is hidden and stops them when the screen closes', () => {
    const { created } = mockAnimate()
    renderGuide()
    setPageHidden(true)
    for (const { animation } of created) expect(animation.pause).toHaveBeenCalled()
    setPageHidden(false)
    for (const { animation } of created) expect(animation.play).toHaveBeenCalled()
    cleanup()
    for (const { animation } of created) expect(animation.cancel).toHaveBeenCalled()
  })

  it('shows still diagrams, without any animation, under prefers-reduced-motion', () => {
    mockReducedMotion(true)
    const { animate } = mockAnimate()
    renderGuide()
    const boards = screen.getAllByRole('img')
    for (const board of boards) {
      expect(board.getAttribute('aria-label')).toMatch(/^Diagrama: .* estão marcadas\.$/)
      expect(board.dataset.motion).toBe('still')
    }
    expect(animate).not.toHaveBeenCalled()
    // Every reachable square is marked: the 8 around the King, the 24 of the Queen.
    expect(within(card('Rei')).getByRole('img').querySelectorAll('[data-light]')).toHaveLength(8)
    expect(within(card('Dama')).getByRole('img').querySelectorAll('[data-light]')).toHaveLength(24)
  })

  it('goes back with "Voltar" and to the game with "Começar a jogar"', () => {
    const props = renderGuide()
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }))
    expect(props.onBack).toHaveBeenCalledTimes(1)
    const start = screen.getByRole('button', { name: 'Começar a jogar' })
    expect(start.classList.contains('btn-primary')).toBe(true)
    fireEvent.click(start)
    expect(props.onStart).toHaveBeenCalledTimes(1)
  })

  it('invites to play and names the mentor as an option, never as a given', () => {
    renderGuide()
    const footer = screen.getByRole('button', { name: 'Começar a jogar' }).closest('footer')!
    expect(footer.querySelector('.guide-footer-text')?.textContent).toBe(
      'Pronto para tentar? Se quiser, o mentor ajuda você a cada lance.',
    )
  })
})
