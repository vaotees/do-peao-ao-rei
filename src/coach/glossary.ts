/** Friendly glossary shown as tooltips wherever these terms appear. */
import type { GlossaryTermId } from './types'

export interface GlossaryEntry {
  term: string
  definition: string
}

export const GLOSSARY: Record<GlossaryTermId, GlossaryEntry> = {
  xeque: {
    term: 'Xeque',
    definition: 'O Rei está sendo atacado. Quem está em xeque precisa salvar o Rei no lance seguinte.',
  },
  'xeque-mate': {
    term: 'Xeque-mate',
    definition: 'Um xeque sem saída: o Rei não tem como escapar, e a partida acaba.',
  },
  roque: {
    term: 'Roque',
    definition:
      'Lance especial: o Rei anda duas casas em direção a uma Torre, e a Torre passa para o outro lado dele. Deixa o Rei mais seguro e coloca a Torre em jogo.',
  },
  garfo: {
    term: 'Garfo',
    definition: 'Uma peça ataca duas ou mais peças adversárias ao mesmo tempo. Normalmente só dá para salvar uma.',
  },
  cravada: {
    term: 'Cravada',
    definition:
      'Uma peça fica presa porque, se sair do lugar, deixa uma peça mais valiosa (ou o Rei) atacada logo atrás dela.',
  },
  'en-passant': {
    term: 'En passant',
    definition:
      'Captura especial de Peão: se o Peão adversário avança duas casas e para ao lado do seu, você pode capturá-lo como se ele tivesse andado uma só. Vale apenas no lance seguinte.',
  },
  'peca-pendurada': {
    term: 'Peça pendurada',
    definition: 'Uma peça atacada e sem defesa suficiente: o adversário pode capturá-la e sair ganhando.',
  },
  afogamento: {
    term: 'Afogamento',
    definition: 'Quem joga não tem nenhum lance permitido, mas não está em xeque. A partida termina empatada.',
  },
  promocao: {
    term: 'Promoção',
    definition: 'Quando um Peão chega à última fileira, ele vira outra peça à sua escolha, quase sempre a Dama.',
  },
  desenvolvimento: {
    term: 'Desenvolvimento',
    definition: 'Tirar Cavalos e Bispos da posição inicial para que eles participem do jogo.',
  },
  centro: {
    term: 'Centro',
    definition: 'As casas d4, e4, d5 e e5. Peças que ocupam ou controlam o centro alcançam mais casas.',
  },
}
