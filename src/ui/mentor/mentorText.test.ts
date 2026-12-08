// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { MENTOR_FEATURES, PRESETS, type MentorSettings } from '../../mentor/settings'
import { FEATURE_DESCRIPTION, PRESET_DESCRIPTION, PRESET_ORDER, idleLine } from './mentorText'

const only = (feature: keyof MentorSettings): MentorSettings => ({ ...PRESETS.off, [feature]: true })

describe('mentor copy', () => {
  it('has one plain line per preset and per feature', () => {
    for (const choice of PRESET_ORDER) expect(PRESET_DESCRIPTION[choice].length).toBeGreaterThan(10)
    for (const feature of MENTOR_FEATURES) expect(FEATURE_DESCRIPTION[feature]).toMatch(/\.$/)
  })

  it('never names presets by the player level', () => {
    const copy = Object.values(PRESET_DESCRIPTION).join(' ').toLowerCase()
    for (const word of ['iniciante', 'avançado', 'intermediário', 'expert', 'nível']) expect(copy).not.toContain(word)
  })

  it('explains the idle card with the viewer’s own help only', () => {
    expect(idleLine(PRESETS.full)).toContain('Depois de cada lance')
    expect(idleLine(PRESETS.discreet)).toContain('dica')
    expect(idleLine(only('trafficLight'))).toContain('casas brilham')
    expect(idleLine(only('warnings'))).toContain('arriscado')
    expect(idleLine(only('radar'))).toContain('anéis')
    expect(idleLine(only('thermometer'))).toContain('barra')
    expect(idleLine(PRESETS.off)).toBe('')
  })
})
