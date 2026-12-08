/**
 * Private, per-player mentor settings. Presets are named by the INTENSITY of help, never by
 * the player's level. Stored per player (seat) in localStorage, on this device only.
 */
export type MentorFeature = 'trafficLight' | 'radar' | 'warnings' | 'hint' | 'narration' | 'thermometer'

export type MentorSettings = Record<MentorFeature, boolean>

export type MentorPresetId = 'full' | 'discreet' | 'off'

export const MENTOR_FEATURES: readonly MentorFeature[] = ['trafficLight', 'radar', 'warnings', 'hint', 'narration', 'thermometer']

export const PRESETS: Record<MentorPresetId, MentorSettings> = {
  full: { trafficLight: true, radar: true, warnings: true, hint: true, narration: true, thermometer: true },
  discreet: { trafficLight: false, radar: true, warnings: false, hint: true, narration: false, thermometer: false },
  off: { trafficLight: false, radar: false, warnings: false, hint: false, narration: false, thermometer: false },
}

export const PRESET_LABEL: Record<MentorPresetId | 'custom', string> = {
  full: 'Mentor completo',
  discreet: 'Mentor discreto',
  off: 'Sem mentor',
  custom: 'Personalizar',
}

export const FEATURE_LABEL: Record<MentorFeature, string> = {
  trafficLight: 'Semáforo',
  radar: 'Radar de perigo',
  warnings: 'Avisos antes do erro',
  hint: 'Dica',
  narration: 'Narração dos lances',
  thermometer: 'Termômetro de vantagem',
}

/** Which preset (if any) these settings correspond to. */
export function presetOf(settings: MentorSettings): MentorPresetId | 'custom' {
  for (const id of Object.keys(PRESETS) as MentorPresetId[]) {
    if (MENTOR_FEATURES.every((f) => PRESETS[id][f] === settings[f])) return id
  }
  return 'custom'
}

export function hasAnyHelp(settings: MentorSettings): boolean {
  return MENTOR_FEATURES.some((f) => settings[f])
}
