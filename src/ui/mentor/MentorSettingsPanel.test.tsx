import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FEATURE_LABEL, MENTOR_FEATURES, PRESETS, type MentorSettings } from '../../mentor/settings'
import { MentorSettingsPanel } from './MentorSettingsPanel'
import { MentorSettingsSheet } from './MentorSettingsSheet'

afterEach(cleanup)

function Harness({ initial = PRESETS.full, onChange }: { initial?: MentorSettings; onChange?: (s: MentorSettings) => void }) {
  const [value, setValue] = useState(initial)
  return (
    <MentorSettingsPanel
      value={value}
      onChange={(next) => {
        onChange?.(next)
        setValue(next)
      }}
    />
  )
}

const radio = (name: string) => screen.getByRole('radio', { name }) as HTMLInputElement
const switchOf = (name: string) => screen.getByRole('switch', { name })

describe('MentorSettingsPanel', () => {
  it('is private and offers presets named by the intensity of help', () => {
    render(<Harness />)
    expect(screen.getByRole('heading', { name: 'Seu mentor (só você vê)' })).toBeTruthy()
    const names = screen.getAllByRole('radio').map((r) => r.getAttribute('aria-labelledby'))
    expect(names.map((id) => document.getElementById(id!)?.textContent)).toEqual([
      'Mentor completo',
      'Mentor discreto',
      'Sem mentor',
      'Personalizar',
    ])
    expect(radio('Mentor completo').checked).toBe(true)
    expect(screen.getByText('Ninguém mais vê suas escolhas.')).toBeTruthy()
  })

  it('applies a preset as a whole', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    fireEvent.click(radio('Mentor discreto'))
    expect(onChange).toHaveBeenLastCalledWith(PRESETS.discreet)
    expect(radio('Mentor discreto').checked).toBe(true)
    fireEvent.click(radio('Sem mentor'))
    expect(onChange).toHaveBeenLastCalledWith(PRESETS.off)
  })

  it('"Personalizar" shows one switch per feature, each with a plain explanation', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    expect(screen.queryAllByRole('switch')).toHaveLength(0)
    fireEvent.click(radio('Personalizar'))
    expect(onChange).not.toHaveBeenCalled()
    const switches = screen.getAllByRole('switch')
    expect(switches).toHaveLength(MENTOR_FEATURES.length)
    for (const feature of MENTOR_FEATURES) {
      const control = switchOf(FEATURE_LABEL[feature])
      expect(control.getAttribute('aria-checked')).toBe('true')
      expect(document.getElementById(control.getAttribute('aria-describedby')!)?.textContent?.length).toBeGreaterThan(20)
    }
    fireEvent.click(switchOf('Termômetro de vantagem'))
    expect(onChange).toHaveBeenLastCalledWith({ ...PRESETS.full, thermometer: false })
    expect(switchOf('Termômetro de vantagem').getAttribute('aria-checked')).toBe('false')
    expect(radio('Personalizar').checked).toBe(true)
  })

  it('stays on "Personalizar" even when the switches match a preset', () => {
    render(<Harness initial={{ ...PRESETS.discreet, narration: true }} />)
    expect(radio('Personalizar').checked).toBe(true)
    fireEvent.click(switchOf('Narração dos lances'))
    expect(radio('Personalizar').checked).toBe(true)
    expect(screen.getAllByRole('switch')).toHaveLength(MENTOR_FEATURES.length)
  })
})

describe('MentorSettingsSheet', () => {
  it('wraps the panel in a sheet (phones) or a dialog (desktop) with "Pronto"', () => {
    const onClose = vi.fn()
    const { rerender } = render(
      <MentorSettingsSheet open onClose={onClose} value={PRESETS.full} onChange={vi.fn()} />,
    )
    expect(screen.getByRole('dialog', { name: 'Seu mentor (só você vê)' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Pronto' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    rerender(<MentorSettingsSheet open onClose={onClose} value={PRESETS.full} onChange={vi.fn()} variant="dialog" />)
    expect(screen.getAllByRole('radio')).toHaveLength(4)
  })
})
