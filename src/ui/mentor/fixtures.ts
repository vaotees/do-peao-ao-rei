/**
 * Fake mentor data for tests and the dev demo (dev/mentor-ui). The messages mirror what the
 * TemplateExplainer writes; nothing here is used by the app itself.
 */
import type { MentorMessage } from '../../coach/types'
import { PRESETS, type MentorSettings } from '../../mentor/settings'
import type { MentorView, PendingWarning, PrivateSummary } from '../../mentor/types'

export function fakeMentorView(patch: Partial<MentorView> = {}): MentorView {
  const settings: MentorSettings = { ...PRESETS.full, ...patch.settings }
  return {
    enabled: Object.values(settings).some(Boolean),
    engineStatus: 'ready',
    overlays: {},
    thermometer: 0.5,
    message: null,
    warning: null,
    canHint: settings.hint,
    thinking: false,
    ...patch,
    settings,
  }
}

export const SAMPLE_MESSAGES = {
  /** 1.Nf3, the viewer's own move. */
  development: {
    text: 'Bom desenvolvimento: seu Cavalo saiu para f3, e peças fora de casa participam mais do jogo.',
    tone: 'info',
    terms: ['desenvolvimento'],
  },
  /** Nc7+ from r3k3/8/8/1N6/8/8/8/4K3 w. */
  fork: {
    text: 'Garfo: seu Cavalo em c7 ataca a Torre e o Rei ao mesmo tempo.',
    tone: 'praise',
    terms: ['garfo', 'xeque'],
    why: 'O Rei das Pretas fica em xeque e a Torre em a8 vale mais que o Cavalo.',
  },
  /** 1.e4 e5 2.Ba6, the viewer's own move. */
  hanging: {
    text: 'Você jogou o Bispo para a6. Atenção: seu Bispo em a6 ficou pendurado.',
    tone: 'warning',
    terms: ['peca-pendurada'],
    why: 'O Peão das Pretas em b7 pode capturar seu Bispo, e nenhuma peça sua o defende.',
  },
  /** 1.f3 e5, told to White: the engine's threat is Qh4#. */
  mateThreat: {
    text: 'As Pretas jogaram o Peão para e5, disputando o centro. Cuidado: as Pretas ameaçam dar xeque-mate com a Dama em h4.',
    tone: 'danger',
    terms: ['centro', 'xeque-mate'],
    why: 'Se as Pretas pudessem jogar de novo agora, a Dama iria para h4 e daria xeque-mate.',
  },
  /** 1.e4 e5, White's best move Nf3. */
  hint: {
    text: 'Dica: leve seu Cavalo para f3 para ameaçar capturar o Peão em e5.',
    tone: 'info',
    terms: [],
    why: 'O Peão em e5 não tem defesa suficiente: você ganharia 1 ponto.',
  },
  /** 1.e4 a6 2.e5 d5 3.exd6 e.p., the viewer's own move. */
  enPassant: {
    text: 'Você capturou um Peão em d5 com o Peão.',
    tone: 'info',
    terms: ['en-passant'],
    why: 'O Peão vale 1 ponto. Se as Pretas capturarem de volta em d6, a troca fica equilibrada.',
  },
} satisfies Record<string, MentorMessage>

export const SAMPLE_WARNINGS = {
  /** 1.f3 e5 2.g4??: the engine's line is 2...Qh4#. */
  danger: {
    move: { from: 'g2', to: 'g4' },
    message: {
      text: 'Cuidado: depois desse lance, as Pretas dão xeque-mate com a Dama em h4. Escolha outro lance para proteger seu Rei.',
      tone: 'danger',
      terms: ['xeque-mate'],
      why: 'Se o seu Peão for para g4, a Dama das Pretas vai para h4 e dá xeque, e seu Rei não tem como escapar.',
    },
  },
  /** 1.e4 e5 2.Ba6?? (without an engine line). */
  hanging: {
    move: { from: 'f1', to: 'a6' },
    message: {
      text: 'Esse lance deixa seu Bispo em a6 pendurado. As Pretas podem capturá-lo e ganhar 3 pontos.',
      tone: 'danger',
      terms: ['peca-pendurada'],
      why: 'O Peão das Pretas em b7 pode capturar seu Bispo, e nenhuma peça sua o defende.',
    },
  },
  /** 1.e4 e5 2.Qh5: 2,4 points worse than the best move, the engine expects 2...Nf6. */
  worse: {
    move: { from: 'd1', to: 'h5' },
    message: {
      text: 'Segundo o motor, esse lance deixa sua posição cerca de 2,4 pontos pior do que o melhor lance. Que tal procurar outro caminho?',
      tone: 'warning',
      terms: [],
      why: 'Depois desse lance, o motor espera que as Pretas respondam com o Cavalo em f6.',
    },
  },
} satisfies Record<string, PendingWarning>

/** A seat that played with every help on. */
export const SAMPLE_SUMMARY: PrivateSummary = {
  goodMoves: 14,
  analysedMoves: 19,
  mistakesAvoided: 2,
  lesson:
    'No lance 9, seu Bispo foi para b5, ficou pendurado e foi capturado. Antes de cada lance, confira se alguma peça sua fica sem defesa.',
  lessonTerms: ['peca-pendurada'],
  movesPlayed: 23,
  warningsUsed: true,
  warningsKept: 1,
  analysisUsed: true,
}
