import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FEATURE_LABEL, MENTOR_FEATURES, PRESETS, PRESET_LABEL } from '../../mentor/settings'
import { PrivateMentorSetup, type PrivateSetupStep } from './PrivateMentorSetup'

afterEach(cleanup)

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const radio = (name: string) => screen.getByRole('radio', { name }) as HTMLInputElement
const heading = () => screen.getByRole('heading', { level: 2 })
const label = () => document.querySelector('.private-setup-step')?.textContent
const curtainSwitch = () => screen.getByRole('switch', { name: 'Cortina entre os turnos' })
/** Every mentor settings panel in the page: a private step shows its own player's only. */
const panels = () => document.querySelectorAll('.mentor-settings')

/** Every word that could reveal a mentor choice. */
const SETTING_WORDS = [...Object.values(PRESET_LABEL), ...MENTOR_FEATURES.map((f) => FEATURE_LABEL[f])]

const LEAD_WITH_CURTAIN = 'Cada um escolhe o próprio mentor numa tela só sua. Ninguém fica sabendo da ajuda do outro.'
const LEAD_WITHOUT_CURTAIN =
  'Cada um escolhe o próprio mentor numa tela só sua. Sem a cortina, os dois veem a ajuda de quem está na vez.'
const PRIVATE_NOTE = 'Ninguém mais vê suas escolhas.'
const NO_CURTAIN_NOTE = 'Sem a cortina, os dois veem a ajuda de quem está na vez.'

describe('PrivateMentorSetup', () => {
  it('starts with the shared step: the curtain, on by default, and a sentence that follows it', () => {
    render(<PrivateMentorSetup onComplete={vi.fn()} />)
    const lead = () => document.querySelector('.private-setup-lead')?.textContent
    expect(curtainSwitch().getAttribute('aria-checked')).toBe('true')
    const hint = document.getElementById(curtainSwitch().getAttribute('aria-describedby')!)?.textContent
    expect(hint).toContain('Desligue só se os dois quiserem.')
    expect(lead()).toBe(LEAD_WITH_CURTAIN)

    // Without the curtain, the help of whoever is on turn shows in front of both: no promise.
    fireEvent.click(curtainSwitch())
    expect(curtainSwitch().getAttribute('aria-checked')).toBe('false')
    expect(lead()).toBe(LEAD_WITHOUT_CURTAIN)
    expect(document.body.textContent).not.toContain('Ninguém fica sabendo')

    fireEvent.click(curtainSwitch())
    expect(lead()).toBe(LEAD_WITH_CURTAIN)
  })

  it('leaves the initial focus to the hosting screen, even under StrictMode', () => {
    render(
      <StrictMode>
        <PrivateMentorSetup onComplete={vi.fn()} />
      </StrictMode>,
    )
    expect(document.activeElement).toBe(document.body)
    click('Continuar')
    expect(heading().textContent).toBe('Passe o aparelho para as Brancas')
    expect(document.activeElement).toBe(heading())
  })

  it('walks a neutral handover before each private step, then reports both choices', () => {
    const onComplete = vi.fn()
    render(<PrivateMentorSetup onComplete={onComplete} />)
    expect(label()).toBe('Passo 1 de 5')
    click('Continuar')

    // Both players just looked at the shared step: White gets the device before any choice shows.
    expect(heading().textContent).toBe('Passe o aparelho para as Brancas')
    expect(document.activeElement).toBe(heading())
    expect(label()).toBe('Passo 2 de 5')
    expect(screen.getByText('Quando estiver com o aparelho, toque em Continuar.')).toBeTruthy()
    expect(panels()).toHaveLength(0)
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
    click('Continuar')

    expect(heading().textContent).toBe('Brancas, escolha seu mentor (só você vê)')
    expect(document.activeElement).toBe(heading())
    expect(label()).toBe('Passo 3 de 5')
    fireEvent.click(radio('Mentor discreto'))
    click('Pronto')

    expect(heading().textContent).toBe('Passe o aparelho para as Pretas')
    expect(document.activeElement).toBe(heading())
    expect(label()).toBe('Passo 4 de 5')
    expect(panels()).toHaveLength(0)
    click('Continuar')

    expect(heading().textContent).toBe('Pretas, escolha seu mentor (só você vê)')
    expect(document.activeElement).toBe(heading())
    expect(label()).toBe('Passo 5 de 5')
    fireEvent.click(radio('Sem mentor'))
    click('Começar a partida')
    expect(onComplete).toHaveBeenCalledWith({ curtain: true, settings: { w: PRESETS.discreet, b: PRESETS.off } })
  })

  it('never shows or hints at the other player’s choice', () => {
    const onComplete = vi.fn()
    const { container } = render(
      <PrivateMentorSetup
        onComplete={onComplete}
        initialSettings={{ w: PRESETS.full, b: { ...PRESETS.discreet, thermometer: true } }}
      />,
    )
    click('Continuar')
    // White's handover: nobody's mentor in the page yet.
    expect(panels()).toHaveLength(0)
    for (const word of SETTING_WORDS) expect(container.textContent).not.toContain(word)
    click('Continuar')
    // White's step: only White's own saved settings.
    expect(radio('Mentor completo').checked).toBe(true)
    fireEvent.click(radio('Sem mentor'))
    click('Pronto')

    // Black's handover: nothing about any choice, no controls of anyone's mentor, no way back.
    const handoverText = container.textContent ?? ''
    for (const word of SETTING_WORDS) expect(handoverText).not.toContain(word)
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
    expect(screen.queryAllByRole('switch')).toHaveLength(0)
    expect(screen.queryByRole('button', { name: 'Voltar' })).toBeNull()
    const handoverHtml = container.innerHTML
    click('Continuar')

    // Black's step: Black's own saved settings ("Personalizar": discreet + thermometer), not White's.
    expect(radio('Sem mentor').checked).toBe(false)
    expect(radio('Personalizar').checked).toBe(true)
    expect(screen.getByRole('switch', { name: 'Termômetro de vantagem' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('switch', { name: 'Semáforo' }).getAttribute('aria-checked')).toBe('false')
    expect(screen.queryByRole('button', { name: 'Voltar' })).toBeNull()
    // White's panel is gone from the page.
    expect(panels()).toHaveLength(1)
    click('Começar a partida')
    expect(onComplete.mock.calls[0][0].settings).toEqual({
      w: PRESETS.off,
      b: { ...PRESETS.discreet, thermometer: true },
    })

    // The handover screen looks the same whatever White chose.
    cleanup()
    const other = render(<PrivateMentorSetup onComplete={vi.fn()} initialSettings={{ w: PRESETS.full }} />)
    click('Continuar')
    click('Continuar')
    fireEvent.click(radio('Mentor completo'))
    click('Pronto')
    expect(other.container.innerHTML).toBe(handoverHtml)
  })

  it('White’s handover looks the same whatever anyone chose', () => {
    const { container } = render(<PrivateMentorSetup onComplete={vi.fn()} />)
    click('Continuar')
    const before = container.innerHTML
    expect(panels()).toHaveLength(0)

    // Back from White's step, after a choice: the same screen, and the choice is not in the page.
    click('Continuar')
    fireEvent.click(radio('Sem mentor'))
    click('Voltar')
    expect(container.innerHTML).toBe(before)
    expect(panels()).toHaveLength(0)
    // Whoever takes the device now may be the other player: White's step starts over.
    click('Continuar')
    expect(radio('Mentor completo').checked).toBe(true)
    expect(radio('Sem mentor').checked).toBe(false)
    fireEvent.click(radio('Personalizar'))
    click('Voltar')
    expect(container.innerHTML).toBe(before)

    // Without the curtain (a choice both made together), the same screen too.
    cleanup()
    const other = render(<PrivateMentorSetup onComplete={vi.fn()} initialCurtain={false} />)
    click('Continuar')
    expect(other.container.innerHTML).toBe(before)
  })

  it('"Voltar" goes back one screen at a time: White’s step to its handover, then the shared step', () => {
    const onCancel = vi.fn()
    render(<PrivateMentorSetup onComplete={vi.fn()} onCancel={onCancel} initialCurtain={false} />)
    expect(curtainSwitch().getAttribute('aria-checked')).toBe('false')
    click('Continuar')
    click('Continuar')
    fireEvent.click(radio('Sem mentor'))

    // White's step goes back to White's handover, never straight to a screen both players see.
    click('Voltar')
    expect(heading().textContent).toBe('Passe o aparelho para as Brancas')
    expect(document.activeElement).toBe(heading())
    expect(panels()).toHaveLength(0)

    click('Voltar')
    expect(heading().textContent).toBe('Dois jogadores, um aparelho')
    expect(document.activeElement).toBe(heading())
    expect(curtainSwitch().getAttribute('aria-checked')).toBe('false')
    expect(panels()).toHaveLength(0)
    // Forward again: White's handover first, as always.
    click('Continuar')
    expect(heading().textContent).toBe('Passe o aparelho para as Brancas')
    click('Voltar')

    click('Voltar')
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('going back through the shared step throws White’s choice away too: the friends may swap colors there', () => {
    const onComplete = vi.fn()
    render(<PrivateMentorSetup onComplete={onComplete} />)
    click('Continuar')
    click('Continuar')
    fireEvent.click(radio('Sem mentor'))
    click('Voltar')
    click('Voltar')
    expect(heading().textContent).toBe('Dois jogadores, um aparelho')

    // Whoever takes White now starts from the full mentor, not from the other one's choice.
    click('Continuar')
    click('Continuar')
    expect(heading().textContent).toBe('Brancas, escolha seu mentor (só você vê)')
    expect(radio('Mentor completo').checked).toBe(true)
    expect(radio('Sem mentor').checked).toBe(false)
    click('Pronto')
    click('Continuar')
    click('Começar a partida')
    expect(onComplete).toHaveBeenCalledWith({ curtain: true, settings: { w: PRESETS.full, b: PRESETS.full } })
  })

  it('the private steps promise no more than the curtain choice gives', () => {
    const { container } = render(<PrivateMentorSetup onComplete={vi.fn()} />)
    click('Continuar')
    click('Continuar')
    // With the curtain, nobody else sees anything, and the step says so.
    expect(heading().textContent).toBe('Brancas, escolha seu mentor (só você vê)')
    expect(screen.getByText('Só você vê')).toBeTruthy()
    expect(screen.getByText(PRIVATE_NOTE)).toBeTruthy()
    expect(screen.queryByText(NO_CURTAIN_NOTE)).toBeNull()

    // Back to the shared step, where both turn the curtain off.
    click('Voltar')
    click('Voltar')
    fireEvent.click(curtainSwitch())
    click('Continuar')
    click('Continuar')
    // White still chooses on a screen of their own (right after White's handover), but during the
    // game both will see the help of whoever is on turn: no lock, no "só você vê", and the note
    // says so.
    expect(heading().textContent).toBe('Brancas, escolha seu mentor')
    expect(label()).toBe('Passo 3 de 5')
    expect(container.textContent).not.toMatch(/só você vê/i)
    expect(screen.queryByText(PRIVATE_NOTE)).toBeNull()
    expect(screen.getByText(NO_CURTAIN_NOTE)).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Seu mentor' })).toBeTruthy()
    click('Pronto')
    click('Continuar')
    expect(heading().textContent).toBe('Pretas, escolha seu mentor')
    expect(label()).toBe('Passo 5 de 5')
    expect(container.textContent).not.toMatch(/só você vê/i)
    expect(screen.queryByText(PRIVATE_NOTE)).toBeNull()
    expect(screen.getByText(NO_CURTAIN_NOTE)).toBeTruthy()
  })
})

describe('PrivateMentorSetup on the setup screen (no curtain step)', () => {
  const HOST_LABEL: Record<PrivateSetupStep, string> = {
    shared: 'Passo 1 de 2',
    'handover-w': 'Passo 2 de 2',
    w: 'Passo 2 de 2 · Brancas',
    'handover-b': 'Passo 2 de 2',
    b: 'Passo 2 de 2 · Pretas',
  }
  const stepLabel = (step: PrivateSetupStep) => HOST_LABEL[step]

  it('starts with White’s handover and keeps the host’s curtain choice', () => {
    const onComplete = vi.fn()
    render(<PrivateMentorSetup onComplete={onComplete} onCancel={vi.fn()} skipCurtainStep initialCurtain={false} stepLabel={stepLabel} />)
    expect(screen.queryByRole('switch', { name: 'Cortina entre os turnos' })).toBeNull()
    // Both players just looked at the host's step: White gets the device first.
    expect(heading().textContent).toBe('Passe o aparelho para as Brancas')
    expect(label()).toBe('Passo 2 de 2')
    expect(panels()).toHaveLength(0)
    // The host moves the focus on mount, not the setup.
    expect(document.activeElement).toBe(document.body)
    click('Continuar')

    // The host's curtain is off: the step promises no privacy, and the note says so.
    expect(heading().textContent).toBe('Brancas, escolha seu mentor')
    expect(document.activeElement).toBe(heading())
    expect(label()).toBe('Passo 2 de 2 · Brancas')
    expect(document.body.textContent).not.toMatch(/só você vê/i)
    // Each step starts from the full mentor.
    expect(radio('Mentor completo').checked).toBe(true)
    expect(screen.getByText(NO_CURTAIN_NOTE)).toBeTruthy()
    expect(screen.queryByText(PRIVATE_NOTE)).toBeNull()
    fireEvent.click(radio('Mentor discreto'))
    click('Pronto')
    expect(heading().textContent).toBe('Passe o aparelho para as Pretas')
    expect(label()).toBe('Passo 2 de 2')
    click('Continuar')
    expect(label()).toBe('Passo 2 de 2 · Pretas')
    expect(radio('Mentor completo').checked).toBe(true)
    fireEvent.click(radio('Sem mentor'))
    click('Começar a partida')
    expect(onComplete).toHaveBeenCalledWith({ curtain: false, settings: { w: PRESETS.discreet, b: PRESETS.off } })
  })

  it('goes back to the host from every step but White’s own, never into White’s choice', () => {
    const onCancel = vi.fn()
    const { container } = render(
      <PrivateMentorSetup onComplete={vi.fn()} onCancel={onCancel} skipCurtainStep stepLabel={stepLabel} />,
    )
    // White's handover: back to the host.
    click('Voltar')
    expect(onCancel).toHaveBeenCalledTimes(1)
    click('Continuar')
    fireEvent.click(radio('Sem mentor'))

    // White's step: back to White's handover, a neutral screen (the host is one more "Voltar").
    click('Voltar')
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(heading().textContent).toBe('Passe o aparelho para as Brancas')
    expect(document.activeElement).toBe(heading())
    for (const word of SETTING_WORDS) expect(container.textContent).not.toContain(word)
    // White's choice went with it: whoever takes the device now starts from the full mentor.
    click('Continuar')
    expect(radio('Mentor completo').checked).toBe(true)
    expect(radio('Sem mentor').checked).toBe(false)
    click('Pronto')

    // The handover says nothing of White's choice; "Voltar" leaves the setup.
    for (const word of SETTING_WORDS) expect(container.textContent).not.toContain(word)
    click('Voltar')
    expect(onCancel).toHaveBeenCalledTimes(2)
    click('Continuar')
    click('Voltar')
    expect(onCancel).toHaveBeenCalledTimes(3)
    // Still on Black's step: nothing here leads back to White's panel.
    expect(panels()).toHaveLength(1)
    expect(heading().textContent).toBe('Pretas, escolha seu mentor (só você vê)')
  })

  it('shows the host’s line next to "Começar a partida" only, on Black’s step; the in-game setup has none', () => {
    const NOTE = 'A partida atual vai terminar.'
    const { unmount } = render(
      <PrivateMentorSetup onComplete={vi.fn()} onCancel={vi.fn()} skipCurtainStep stepLabel={stepLabel} startNote={NOTE} />,
    )
    // White's handover, White's step and Black's handover start nothing: no line there.
    expect(screen.queryByText(NOTE)).toBeNull()
    click('Continuar')
    expect(screen.queryByText(NOTE)).toBeNull()
    click('Pronto')
    expect(screen.queryByText(NOTE)).toBeNull()
    click('Continuar')
    const start = screen.getByRole('button', { name: 'Começar a partida' })
    const note = screen.getByText(NOTE)
    // In the bar of buttons, and read with the button it is about.
    expect(note.parentElement).toBe(start.parentElement)
    expect(note.classList.contains('private-setup-note')).toBe(true)
    expect(document.getElementById(start.getAttribute('aria-describedby')!)).toBe(note)
    unmount()

    // The in-game private setup (no startNote): nothing of it on any step.
    render(<PrivateMentorSetup onComplete={vi.fn()} />)
    for (const name of ['Continuar', 'Continuar', 'Pronto', 'Continuar']) click(name)
    expect(document.querySelector('.private-setup-note')).toBeNull()
    expect(screen.getByRole('button', { name: 'Começar a partida' }).hasAttribute('aria-describedby')).toBe(false)
  })

  it('without a host to go back to, nothing after White’s step has "Voltar"', () => {
    render(<PrivateMentorSetup onComplete={vi.fn()} />)
    // The shared step: no "Voltar" without `onCancel`.
    expect(screen.queryByRole('button', { name: 'Voltar' })).toBeNull()
    click('Continuar')
    // White's handover and White's step go back (to the shared step, to White's handover).
    expect(screen.getByRole('button', { name: 'Voltar' })).toBeTruthy()
    click('Continuar')
    expect(screen.getByRole('button', { name: 'Voltar' })).toBeTruthy()
    click('Pronto')
    // Black's handover and Black's step do not: nothing leads back into White's choice.
    expect(screen.queryByRole('button', { name: 'Voltar' })).toBeNull()
    click('Continuar')
    expect(screen.queryByRole('button', { name: 'Voltar' })).toBeNull()
    expect(label()).toBe('Passo 5 de 5')
  })
})
