import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FEATURE_LABEL, MENTOR_FEATURES, PRESETS, PRESET_LABEL } from '../../mentor/settings'
import { PrivateMentorSetup, type PrivateSetupStep } from './PrivateMentorSetup'

afterEach(cleanup)

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const radio = (name: string) => screen.getByRole('radio', { name }) as HTMLInputElement
const heading = () => screen.getByRole('heading', { level: 2 })

/** Every word that could reveal a mentor choice. */
const SETTING_WORDS = [...Object.values(PRESET_LABEL), ...MENTOR_FEATURES.map((f) => FEATURE_LABEL[f])]

describe('PrivateMentorSetup', () => {
  it('starts with the shared step: the curtain, on by default', () => {
    render(<PrivateMentorSetup onComplete={vi.fn()} />)
    const curtain = screen.getByRole('switch', { name: 'Cortina entre os turnos' })
    expect(curtain.getAttribute('aria-checked')).toBe('true')
    const hint = document.getElementById(curtain.getAttribute('aria-describedby')!)?.textContent
    expect(hint).toContain('Desligue só se os dois quiserem.')
    fireEvent.click(curtain)
    expect(curtain.getAttribute('aria-checked')).toBe('false')
  })

  it('leaves the initial focus to the hosting screen, even under StrictMode', () => {
    render(
      <StrictMode>
        <PrivateMentorSetup onComplete={vi.fn()} />
      </StrictMode>,
    )
    expect(document.activeElement).toBe(document.body)
    click('Continuar')
    expect(document.activeElement).toBe(heading())
  })

  it('walks White, a neutral handover and Black, then reports both choices', () => {
    const onComplete = vi.fn()
    render(<PrivateMentorSetup onComplete={onComplete} />)
    click('Continuar')
    expect(heading().textContent).toBe('Brancas, escolha seu mentor (só você vê)')
    expect(document.activeElement).toBe(heading())
    fireEvent.click(radio('Mentor discreto'))
    click('Pronto')
    expect(heading().textContent).toBe('Passe o aparelho para as Pretas')
    click('Continuar')
    expect(heading().textContent).toBe('Pretas, escolha seu mentor (só você vê)')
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
    // White's step: only White's own saved settings.
    expect(radio('Mentor completo').checked).toBe(true)
    fireEvent.click(radio('Sem mentor'))
    click('Pronto')

    // Handover: nothing about any choice, no controls of anyone's mentor, no way back.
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
    expect(container.querySelectorAll('.mentor-settings')).toHaveLength(1)
    click('Começar a partida')
    expect(onComplete.mock.calls[0][0].settings).toEqual({
      w: PRESETS.off,
      b: { ...PRESETS.discreet, thermometer: true },
    })

    // The handover screen looks the same whatever White chose.
    cleanup()
    const other = render(<PrivateMentorSetup onComplete={vi.fn()} initialSettings={{ w: PRESETS.full }} />)
    click('Continuar')
    fireEvent.click(radio('Mentor completo'))
    click('Pronto')
    expect(other.container.innerHTML).toBe(handoverHtml)
  })

  it('can go back from White’s step to the shared step, and cancel from there', () => {
    const onCancel = vi.fn()
    render(<PrivateMentorSetup onComplete={vi.fn()} onCancel={onCancel} initialCurtain={false} />)
    expect(screen.getByRole('switch', { name: 'Cortina entre os turnos' }).getAttribute('aria-checked')).toBe('false')
    click('Continuar')
    click('Voltar')
    expect(heading().textContent).toBe('Dois jogadores, um aparelho')
    click('Voltar')
    expect(onCancel).toHaveBeenCalledTimes(1)
  })
})

describe('PrivateMentorSetup on the setup screen (no curtain step)', () => {
  const HOST_LABEL: Record<PrivateSetupStep, string> = {
    shared: 'Passo 1 de 2',
    w: 'Passo 2 de 2 · Brancas',
    handover: 'Passo 2 de 2',
    b: 'Passo 2 de 2 · Pretas',
  }
  const stepLabel = (step: PrivateSetupStep) => HOST_LABEL[step]
  const label = () => document.querySelector('.private-setup-step')?.textContent

  it('starts with White’s private step and keeps the host’s curtain choice', () => {
    const onComplete = vi.fn()
    render(<PrivateMentorSetup onComplete={onComplete} onCancel={vi.fn()} skipCurtainStep initialCurtain={false} stepLabel={stepLabel} />)
    expect(screen.queryByRole('switch', { name: 'Cortina entre os turnos' })).toBeNull()
    expect(heading().textContent).toBe('Brancas, escolha seu mentor (só você vê)')
    // The host moves the focus on mount, not the setup.
    expect(document.activeElement).toBe(document.body)
    expect(label()).toBe('Passo 2 de 2 · Brancas')
    // Each step starts from the full mentor.
    expect(radio('Mentor completo').checked).toBe(true)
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

  it('goes back to the host from every step, never into White’s choice', () => {
    const onCancel = vi.fn()
    const { container } = render(
      <PrivateMentorSetup onComplete={vi.fn()} onCancel={onCancel} skipCurtainStep stepLabel={stepLabel} />,
    )
    click('Voltar')
    expect(onCancel).toHaveBeenCalledTimes(1)
    fireEvent.click(radio('Sem mentor'))
    click('Pronto')
    // The handover says nothing of White's choice; "Voltar" leaves the setup.
    for (const word of SETTING_WORDS) expect(container.textContent).not.toContain(word)
    click('Voltar')
    expect(onCancel).toHaveBeenCalledTimes(2)
    click('Continuar')
    click('Voltar')
    expect(onCancel).toHaveBeenCalledTimes(3)
    // Still on Black's step: nothing here leads back to White's panel.
    expect(container.querySelectorAll('.mentor-settings')).toHaveLength(1)
    expect(heading().textContent).toBe('Pretas, escolha seu mentor (só você vê)')
  })

  it('shows the host’s line next to "Começar a partida" only, on Black’s step; the in-game setup has none', () => {
    const NOTE = 'A partida atual vai terminar.'
    const { unmount } = render(
      <PrivateMentorSetup onComplete={vi.fn()} onCancel={vi.fn()} skipCurtainStep stepLabel={stepLabel} startNote={NOTE} />,
    )
    // White's step and the handover start nothing: no line there.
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
    for (const name of ['Continuar', 'Pronto', 'Continuar']) click(name)
    expect(document.querySelector('.private-setup-note')).toBeNull()
    expect(screen.getByRole('button', { name: 'Começar a partida' }).hasAttribute('aria-describedby')).toBe(false)
  })

  it('without a host to go back to, the 4-step setup has no "Voltar" after White’s step', () => {
    render(<PrivateMentorSetup onComplete={vi.fn()} />)
    click('Continuar')
    expect(screen.getByRole('button', { name: 'Voltar' })).toBeTruthy()
    click('Pronto')
    expect(screen.queryByRole('button', { name: 'Voltar' })).toBeNull()
    click('Continuar')
    expect(screen.queryByRole('button', { name: 'Voltar' })).toBeNull()
    expect(label()).toBe('Passo 4 de 4')
  })
})
