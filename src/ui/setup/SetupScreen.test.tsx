import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_COMPUTER_GAME, FRIEND_GAME } from '../../game/config'
import { PRESETS } from '../../mentor/settings'
import { getSeatSettings, resetSeatSettingsStore, setSeatSettings } from '../../mentor/settingsStore'
import { ENDS_GAME_NOTE } from '../game/gameText'
import { CURTAIN_CHOICE_KEY } from '../screens/useHotSeat'
import { SETUP_TITLE, SetupScreen, type SetupScreenProps } from './SetupScreen'

beforeEach(() => {
  localStorage.clear()
  resetSeatSettingsStore()
})

afterEach(cleanup)

function renderSetup(props: Partial<SetupScreenProps> = {}) {
  const handlers = { onBack: vi.fn(), onStart: vi.fn() }
  render(<SetupScreen {...handlers} {...props} />)
  return handlers
}

const radio = (name: string) => screen.getByRole<HTMLInputElement>('radio', { name })
const button = (name: string) => screen.getByRole('button', { name })
/** The step label(s) showing (step 1 stays in the page, hidden, while step 2 shows). */
const stepLabel = () =>
  [...document.querySelectorAll('.private-setup-step')].filter((el) => !el.closest('[hidden]')).map((el) => el.textContent)
const curtainSwitch = () => screen.queryByRole('switch', { name: 'Cortina entre os turnos' })
const heading = (level: number) => screen.getByRole('heading', { level })
/** Step 2 only (step 1 stays in the page, hidden, with its own texts). */
const stepTwo = () => within(document.querySelector<HTMLElement>('.setup-screen-step-two')!)

const PRIVATE_NOTE = 'Ninguém mais vê suas escolhas.'
const NO_CURTAIN_NOTE = 'Sem a cortina, os dois veem a ajuda de quem está na vez.'

describe('SetupScreen: step 1, "Contra quem?"', () => {
  it('shows step 1 of 2 with Computador preselected (Calmo, Brancas)', () => {
    renderSetup()
    expect(SETUP_TITLE).toBe('Nova partida')
    expect(heading(1).textContent).toBe('Nova partida')
    expect(stepLabel()).toEqual(['Passo 1 de 2'])
    expect(radio('Computador').checked).toBe(true)
    expect(radio('Calmo').checked).toBe(true)
    expect(radio('Brancas').checked).toBe(true)
    expect(curtainSwitch()).toBeNull()
    expect(button('Continuar').classList.contains('btn-primary')).toBe(true)
    expect(DEFAULT_COMPUTER_GAME).toMatchObject({ personality: 'calmo', humanColor: 'w' })
  })

  it('preselects the computer game played in this session', () => {
    renderSetup({ initialComputer: { opponent: 'computer', personality: 'afiado', humanColor: 'b' } })
    expect(radio('Computador').checked).toBe(true)
    expect(radio('Afiado').checked).toBe(true)
    expect(radio('Pretas').checked).toBe(true)
  })

  it('"Voltar" on step 1 leaves the setup (to the home screen)', () => {
    const { onBack, onStart } = renderSetup()
    fireEvent.click(button('Voltar'))
    expect(onBack).toHaveBeenCalledTimes(1)
    expect(onStart).not.toHaveBeenCalled()
  })

  it('between friends, the shared curtain switch shows on step 1, from the choice made on this device', () => {
    localStorage.setItem(CURTAIN_CHOICE_KEY, 'false')
    renderSetup()
    fireEvent.click(radio('Amigo no mesmo aparelho'))
    expect(curtainSwitch()?.getAttribute('aria-checked')).toBe('false')
    fireEvent.click(curtainSwitch()!)
    expect(curtainSwitch()?.getAttribute('aria-checked')).toBe('true')
    // Nothing is saved before the game starts.
    expect(localStorage.getItem(CURTAIN_CHOICE_KEY)).toBe('false')
    // Back to the computer: its options come back as they were.
    fireEvent.click(radio('Computador'))
    expect(curtainSwitch()).toBeNull()
    expect(radio('Calmo').checked).toBe(true)
  })

  it('switched off, the curtain gets a line under it: both will see the help of whoever is on turn', () => {
    renderSetup()
    fireEvent.click(radio('Amigo no mesmo aparelho'))
    // On (the default): the switch alone, as always.
    expect(screen.queryByText(NO_CURTAIN_NOTE)).toBeNull()
    fireEvent.click(curtainSwitch()!)
    const line = screen.getByText(NO_CURTAIN_NOTE)
    // Under the switch, so turning it off never moves the switch.
    expect(curtainSwitch()!.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(curtainSwitch()!)
    expect(screen.queryByText(NO_CURTAIN_NOTE)).toBeNull()
    // Against the computer there is no curtain, and no line.
    fireEvent.click(curtainSwitch()!)
    fireEvent.click(radio('Computador'))
    expect(screen.queryByText(NO_CURTAIN_NOTE)).toBeNull()
  })
})

describe('SetupScreen: step 2 against the computer', () => {
  it('shows the player\'s own mentor as saved on this device; "Começar a partida" saves it and starts the game', () => {
    setSeatSettings('solo', PRESETS.discreet)
    const { onStart } = renderSetup()
    fireEvent.click(radio('Equilibrado'))
    fireEvent.click(radio('Pretas'))
    fireEvent.click(button('Continuar'))

    expect(stepLabel()).toEqual(['Passo 2 de 2'])
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Seu mentor (só você vê)')
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2 }))
    expect(radio('Mentor discreto').checked).toBe(true)
    // Against the computer the help is the player's alone, as always.
    expect(screen.getByText('Só você vê')).toBeTruthy()
    expect(screen.getByText(PRIVATE_NOTE)).toBeTruthy()
    expect(screen.queryByText(NO_CURTAIN_NOTE)).toBeNull()

    fireEvent.click(radio('Sem mentor'))
    // Saved only when the game starts.
    expect(getSeatSettings('solo')).toEqual(PRESETS.discreet)
    fireEvent.click(button('Começar a partida'))
    expect(onStart).toHaveBeenCalledTimes(1)
    expect(onStart).toHaveBeenCalledWith({ opponent: 'computer', personality: 'equilibrado', humanColor: 'b' })
    expect(getSeatSettings('solo')).toEqual(PRESETS.off)
  })

  it('"Voltar" on step 2 goes back to step 1 with its choices, and the focus on the title', () => {
    renderSetup()
    fireEvent.click(radio('Afiado'))
    fireEvent.click(button('Continuar'))
    fireEvent.click(button('Voltar'))
    expect(stepLabel()).toEqual(['Passo 1 de 2'])
    expect(radio('Afiado').checked).toBe(true)
    expect(document.activeElement).toBe(heading(1))
  })
})

describe('SetupScreen: step 2 between friends', () => {
  it('two private steps, each from the full mentor; the game starts without another setup', () => {
    // What each color chose last time on this device is never shown (friends swap colors).
    setSeatSettings('local-w', PRESETS.off)
    setSeatSettings('local-b', PRESETS.off)
    const { onStart } = renderSetup()
    fireEvent.click(radio('Amigo no mesmo aparelho'))
    fireEvent.click(curtainSwitch()!)
    fireEvent.click(curtainSwitch()!)
    fireEvent.click(button('Continuar'))

    // Both players looked at step 1 together: White gets the device before any choice shows.
    expect(stepLabel()).toEqual(['Passo 2 de 2'])
    expect(heading(2).textContent).toBe('Passe o aparelho para as Brancas')
    expect(document.activeElement).toBe(heading(2))
    expect(document.querySelector('.mentor-settings')).toBeNull()
    expect(screen.queryByRole('radio', { name: 'Mentor completo' })).toBeNull()
    fireEvent.click(button('Continuar'))

    // White's private step.
    expect(stepLabel()).toEqual(['Passo 2 de 2 · Brancas'])
    expect(heading(2).textContent).toBe('Brancas, escolha seu mentor (só você vê)')
    expect(document.activeElement).toBe(heading(2))
    expect(radio('Mentor completo').checked).toBe(true)
    // The curtain is on: the help will be White's alone.
    expect(screen.getByText(PRIVATE_NOTE)).toBeTruthy()
    fireEvent.click(radio('Mentor discreto'))
    fireEvent.click(button('Pronto'))

    // The handover is neutral: no mentor choice in the page.
    expect(stepLabel()).toEqual(['Passo 2 de 2'])
    expect(heading(2).textContent).toBe('Passe o aparelho para as Pretas')
    expect(document.activeElement).toBe(heading(2))
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
    expect(screen.queryByText(/discreto/i)).toBeNull()
    fireEvent.click(button('Continuar'))

    // Black's private step starts from the full mentor, not from White's choice.
    expect(stepLabel()).toEqual(['Passo 2 de 2 · Pretas'])
    expect(heading(2).textContent).toBe('Pretas, escolha seu mentor (só você vê)')
    expect(radio('Mentor completo').checked).toBe(true)
    fireEvent.click(radio('Sem mentor'))
    fireEvent.click(button('Começar a partida'))

    expect(onStart).toHaveBeenCalledTimes(1)
    expect(onStart).toHaveBeenCalledWith(FRIEND_GAME, { curtain: true })
    expect(getSeatSettings('local-w')).toEqual(PRESETS.discreet)
    expect(getSeatSettings('local-b')).toEqual(PRESETS.off)
    expect(localStorage.getItem(CURTAIN_CHOICE_KEY)).toBe('true')
  })

  it('carries the curtain choice made on step 1, and says on each private step what it means', () => {
    const { onStart } = renderSetup()
    const stepTwoText = () => document.querySelector('.setup-screen-step-two')?.textContent ?? ''
    fireEvent.click(radio('Amigo no mesmo aparelho'))
    fireEvent.click(curtainSwitch()!)
    fireEvent.click(button('Continuar'))
    fireEvent.click(button('Continuar'))
    // Still chosen on a screen of one's own, but without the curtain both will see the help during
    // the game: no "só você vê", and the note says so.
    expect(heading(2).textContent).toBe('Brancas, escolha seu mentor')
    expect(stepTwoText()).not.toMatch(/só você vê/i)
    expect(stepTwo().getByText(NO_CURTAIN_NOTE)).toBeTruthy()
    expect(screen.queryByText(PRIVATE_NOTE)).toBeNull()
    fireEvent.click(button('Pronto'))
    fireEvent.click(button('Continuar'))
    expect(heading(2).textContent).toBe('Pretas, escolha seu mentor')
    expect(stepTwoText()).not.toMatch(/só você vê/i)
    expect(stepTwo().getByText(NO_CURTAIN_NOTE)).toBeTruthy()
    expect(screen.queryByText(PRIVATE_NOTE)).toBeNull()
    fireEvent.click(button('Começar a partida'))
    expect(onStart).toHaveBeenCalledWith(FRIEND_GAME, { curtain: false })
    expect(localStorage.getItem(CURTAIN_CHOICE_KEY)).toBe('false')
  })

  /** From step 1 between friends to each screen of step 2 (White picks "Sem mentor" on the way). */
  const toWhiteHandover = () => fireEvent.click(button('Continuar'))
  const toBlackHandover = () => {
    toWhiteHandover()
    fireEvent.click(button('Continuar'))
    fireEvent.click(radio('Sem mentor'))
    fireEvent.click(button('Pronto'))
  }
  const toBlackStep = () => {
    toBlackHandover()
    fireEvent.click(button('Continuar'))
  }

  it.each([
    ["White's handover", toWhiteHandover],
    ["Black's handover", toBlackHandover],
    ["Black's step", toBlackStep],
  ])('"Voltar" on %s goes back to step 1 and throws both choices away', (_where, goThere) => {
    const { onStart, onBack } = renderSetup()
    fireEvent.click(radio('Amigo no mesmo aparelho'))
    goThere()
    fireEvent.click(button('Voltar'))

    expect(stepLabel()).toEqual(['Passo 1 de 2'])
    expect(radio('Amigo no mesmo aparelho').checked).toBe(true)
    expect(document.activeElement).toBe(heading(1))
    expect(onBack).not.toHaveBeenCalled()
    expect(onStart).not.toHaveBeenCalled()
    expect(getSeatSettings('local-w')).toEqual(PRESETS.full)

    // Whoever holds the device now never sees White's choice: White's handover, then White's
    // step from the full mentor again.
    fireEvent.click(button('Continuar'))
    expect(heading(2).textContent).toBe('Passe o aparelho para as Brancas')
    fireEvent.click(button('Continuar'))
    expect(stepLabel()).toEqual(['Passo 2 de 2 · Brancas'])
    expect(radio('Mentor completo').checked).toBe(true)
  })

  it('"Voltar" on White\'s step goes back to White\'s handover, throwing White\'s choice away, then to step 1', () => {
    renderSetup()
    fireEvent.click(radio('Amigo no mesmo aparelho'))
    fireEvent.click(button('Continuar'))
    fireEvent.click(button('Continuar'))
    fireEvent.click(radio('Sem mentor'))
    fireEvent.click(button('Voltar'))
    // A neutral screen: White's choice is not in the page.
    expect(stepLabel()).toEqual(['Passo 2 de 2'])
    expect(heading(2).textContent).toBe('Passe o aparelho para as Brancas')
    expect(document.activeElement).toBe(heading(2))
    expect(document.querySelector('.mentor-settings')).toBeNull()
    // Whoever takes the device now may be the other player: White's step starts over.
    fireEvent.click(button('Continuar'))
    expect(stepLabel()).toEqual(['Passo 2 de 2 · Brancas'])
    expect(radio('Mentor completo').checked).toBe(true)
    expect(radio('Sem mentor').checked).toBe(false)
    fireEvent.click(button('Voltar'))
    expect(heading(2).textContent).toBe('Passe o aparelho para as Brancas')
    fireEvent.click(button('Voltar'))
    expect(stepLabel()).toEqual(['Passo 1 de 2'])
    expect(document.activeElement).toBe(heading(1))
  })
})

describe('SetupScreen: a game in progress', () => {
  const note = () => screen.queryByText(ENDS_GAME_NOTE)
  /** The line "Começar a partida" is described by, if any. */
  const startDescription = () => {
    const id = button('Começar a partida').getAttribute('aria-describedby')
    return id ? document.getElementById(id) : null
  }

  it('against the computer, step 2 says next to "Começar a partida" that the current game will end', () => {
    renderSetup({ endsCurrentGame: true })
    // The in-game "Nova partida" dialog's own sentence.
    expect(ENDS_GAME_NOTE).toBe('A partida atual vai terminar.')
    // Step 1 starts nothing yet.
    expect(note()).toBeNull()
    fireEvent.click(button('Continuar'))
    // In the bar of buttons (it stays in view with them), and read with the button.
    expect(note()?.parentElement).toBe(button('Começar a partida').parentElement)
    expect(startDescription()).toBe(note())
  })

  it("between friends, only Black's step says it: the one that ends with \"Começar a partida\"", () => {
    renderSetup({ endsCurrentGame: true })
    fireEvent.click(radio('Amigo no mesmo aparelho'))
    expect(note()).toBeNull()
    fireEvent.click(button('Continuar'))
    expect(note()).toBeNull()
    fireEvent.click(button('Continuar'))
    expect(note()).toBeNull()
    fireEvent.click(button('Pronto'))
    expect(note()).toBeNull()
    fireEvent.click(button('Continuar'))
    expect(stepLabel()).toEqual(['Passo 2 de 2 · Pretas'])
    expect(note()?.parentElement).toBe(button('Começar a partida').parentElement)
    expect(startDescription()).toBe(note())
  })

  it('says nothing of the kind without a game in progress', () => {
    renderSetup()
    fireEvent.click(button('Continuar'))
    expect(note()).toBeNull()
    expect(startDescription()).toBeNull()
    fireEvent.click(button('Voltar'))
    fireEvent.click(radio('Amigo no mesmo aparelho'))
    fireEvent.click(button('Continuar'))
    fireEvent.click(button('Continuar'))
    fireEvent.click(button('Pronto'))
    fireEvent.click(button('Continuar'))
    expect(note()).toBeNull()
    expect(startDescription()).toBeNull()
  })
})
