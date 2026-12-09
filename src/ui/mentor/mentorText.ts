/**
 * Interface copy of the private mentor (Brazilian Portuguese, friendly, no jargon). Chess
 * statements never live here: those come from the explainer, built from engine facts. This
 * file only explains what each kind of help does.
 */
import type { MentorFeature, MentorPresetId, MentorSettings } from '../../mentor/settings'

export type PresetChoice = MentorPresetId | 'custom'

/** Order of the preset cards: by intensity of help, then "Personalizar". */
export const PRESET_ORDER: readonly PresetChoice[] = ['full', 'discreet', 'off', 'custom']

/** One plain line under each preset card (named by help intensity, never by player level). */
export const PRESET_DESCRIPTION: Record<PresetChoice, string> = {
  full: 'Todas as ajudas ligadas, do semáforo à narração.',
  discreet: 'Só o radar de perigo e a dica quando você pedir.',
  off: 'Nenhuma ajuda durante a partida.',
  custom: 'Você liga e desliga cada ajuda.',
}

/** One plain line under each feature switch. */
export const FEATURE_DESCRIPTION: Record<MentorFeature, string> = {
  trafficLight: 'Ao escolher uma peça, cada casa brilha em verde (bom), laranja (ok) ou vermelho (perigo).',
  radar: 'Anéis mostram suas peças em perigo e as peças que você pode ganhar.',
  warnings: 'Antes de um lance arriscado, o mentor explica o perigo.',
  hint: 'Mostra o melhor lance com uma seta e o motivo, quando você pedir.',
  narration: 'Depois de cada lance, uma ou duas frases sobre o que aconteceu.',
  thermometer: 'Uma barra ao lado do tabuleiro mostra quem está melhor.',
}

/** Under the mentor settings, while the viewer's help shows to them alone. */
export const PRIVATE_NOTE = 'Ninguém mais vê suas escolhas.'

/**
 * Two friends without the curtain: the help of whoever is on turn shows on the screen in front
 * of both. Said instead of PRIVATE_NOTE then, and on the steps where they turn the curtain off.
 */
export const NO_CURTAIN_NOTE = 'Sem a cortina, os dois veem a ajuda de quem está na vez.'

export const STATUS_PREPARING = 'Preparando o mentor…'
export const STATUS_PREPARING_DETAIL = 'Na primeira vez, isso leva alguns segundos.'
export const STATUS_THINKING = 'pensando…'
export const STATUS_ERROR = 'Não deu para preparar a análise agora. A partida continua normalmente.'

/**
 * What the mentor card says while there is no message: how the viewer's own help shows up.
 * Depends only on the viewer's settings (never on anyone else's).
 */
export function idleLine(settings: MentorSettings): string {
  if (settings.narration) return 'Depois de cada lance, eu conto aqui o que aconteceu.'
  if (settings.hint) return 'Quando quiser uma ideia, peça uma dica.'
  if (settings.trafficLight) return 'Escolha uma peça: as casas brilham mostrando se o lance é bom.'
  if (settings.warnings) return 'Se um lance for arriscado, eu aviso antes.'
  if (settings.radar) return 'Fique de olho nos anéis: vermelho é perigo, dourado é uma peça que você pode ganhar.'
  if (settings.thermometer) return 'A barra ao lado do tabuleiro mostra quem está melhor.'
  return ''
}
