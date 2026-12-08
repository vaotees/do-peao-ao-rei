import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FEATURE_LABEL, MENTOR_FEATURES, PRESETS, PRESET_LABEL } from '../../mentor/settings'
import { PrivateMentorSetup } from './PrivateMentorSetup'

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
