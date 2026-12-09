import { describe, expect, it } from 'vitest'
import { mateInOneThreat, mateThreatAfter } from '../mentor/analysis'
import { analyzeMove } from './analyzeMove'
import { TemplateExplainer } from './TemplateExplainer'
import type { GameLessonFacts, MentorMessage } from './types'

const explainer = new TemplateExplainer()
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
/** 1.e4 e5: White to move. */
const E4E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
/** 1.e4: Black to move. */
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
/** 1.f3 e5: White to move (2.g4?? allows Qh4#). */
const FOOLS = 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2'
/** 1.f3 e5 2.g4: Black mates with Qh4#. */
const FOOLS_G4 = 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2'
/** 1.e4 e5 2.Bc4 Nc6: White to move (3.Qh5 threatens Qxf7#). */
const BEFORE_QH5 = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR w KQkq - 2 3'
/** 1.e4 e5 2.Qh5 Nc6: White to move (3.Bc4 threatens Qxf7#). */
const BEFORE_BC4 = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3'
/** Italian game: White can play Bxf7+ (the Bishop is then lost to Kxf7). */
const ITALIAN = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4'
/** The Knight on b5 forks the Rook on a8 and the King on e8 from c7. */
const FORK_CHECK = 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1'
/** The Knight on b5 forks both Rooks from c7. */
const FORK_ROOKS = 'r3r1k1/8/8/1N6/8/8/8/7K w - - 0 1'
/** White's Queen can take d5, but the f6 Knight takes it back. */
const QXD5 = '4k3/8/5n2/3p4/8/8/3Q4/4K3 w - - 0 1'
const QXD5_ENGINE = { bestScore: { kind: 'cp' as const, value: 600 }, moveScore: { kind: 'cp' as const, value: -300 }, pv: ['d2d5', 'f6d5', 'e1e2'] }
/** 1.e4 e5 2.Nf3 Nc6 3.Bb5 a6: the a6 Pawn attacks the Bishop on b5 (4.Ba4 saves it). */
const RUY = 'r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 4'
/** White mates in 2 along the e-file: 1.Re8+ Rxe8 2.Qxe8#. */
const BACK_RANK = '3r2k1/5ppp/8/8/8/8/4RPPP/4Q1K1 w - - 0 1'
const BACK_RANK_ENGINE = { bestScore: { kind: 'mate' as const, moves: 2 }, moveScore: { kind: 'mate' as const, moves: 2 }, pv: ['e2e8', 'd8e8', 'e1e8'] }
/** A lone Rook against a lone King: Ra8+ checks, Ra2 is a quiet move. */
const ROOK = '4k3/8/8/8/8/8/8/R3K3 w - - 0 1'
/** White's castling allows Qh2#: the Bishop on d6 covers h2 once the Queen gets there. */
const CASTLE_INTO_MATE = '1k6/8/3b4/8/5q2/8/P4PP1/4K2R w K - 0 1'
/** White's castling takes the King away from the Bishop on e2, which the Rook on e8 attacks. */
const CASTLE_HANGS = '4r1k1/8/8/8/8/8/4B3/4K2R w K - 0 1'
/** White's castling gives check: the Rook lands on f1, facing the King on f8. */
const CASTLE_CHECK = '5k2/8/8/8/8/8/8/4K2R w K - 0 1'
/** Black's castling allows Qh7#: the Bishop on d3 covers h7 once the Queen gets there. */
const THEY_CASTLE_INTO_MATE = '4k2r/p4pp1/8/5Q2/8/3B4/8/1K6 b k - 0 1'
/** Black's castling takes the King away from the Bishop on e7, which the Rook on e1 attacks. */
const THEY_CASTLE_HANGS = '4k2r/4b3/8/8/8/8/8/4R1K1 b k - 0 1'
/** 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6: White to move (4.O-O is a gambit, it leaves the e4 Pawn hanging). */
const TWO_KNIGHTS = 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4'
/** The Rook on a7 attacks the Pawn on e7, which escapes by promoting on e8. */
const PROMOTION_ESCAPES = '8/r3P3/8/8/8/8/8/2K4k w - - 0 1'
/** The Pawn promotes on e8 with check: the new Queen faces the King on a8. */
const PROMOTION_CHECK = 'k7/4P3/8/8/8/8/8/4K3 w - - 0 1'

/** Sentences end with ".", "!" or "?" followed by a space or the end. */
const sentences = (text: string) => text.split(/(?<=[.!?])\s+/).filter(Boolean)
/** Move notation (SAN, in English or Portuguese letters) never appears in what the mentor says. */
const NOTATION = /\b[KQRBNDTC][a-h1-8]?x?[a-h][1-8]\b|\b[a-h]x[a-h][1-8]\b|O-O|[+#=]/
const colons = (sentence: string) => sentence.split(':').length - 1

/**
 * Every message: plain words, at most two sentences, each a real sentence (no lone "Boa!") with
 * at most one colon ("Dica: leve seu Cavalo para c3: desenvolver…" reads badly).
 */
function expectPlain(msg: MentorMessage) {
  for (const part of [msg.text, msg.why ?? '']) {
    expect(part).not.toMatch(NOTATION)
    expect(sentences(part).length).toBeLessThanOrEqual(2)
    for (const sentence of sentences(part)) {
      expect(sentence.split(' ').length).toBeGreaterThanOrEqual(4)
      expect(colons(sentence), sentence).toBeLessThanOrEqual(1)
    }
  }
  expect(msg.why ?? '').not.toMatch(/Linha do motor|lance mais forte/)
}

describe('TemplateExplainer.narrate', () => {
  it('praises development in friendly Portuguese, from the mover’s point of view', () => {
    const msg = explainer.narrateNow(analyzeMove(START, 'Nf3'), { viewer: 'w' })
    expect(msg.text).toBe('Bom desenvolvimento: seu Cavalo saiu para f3, e peças fora de casa participam mais do jogo.')
    expect(msg.terms).toContain('desenvolvimento')
    expectPlain(msg)
  })

  it('names the computer by its personality, with singular verbs; two friends by color', () => {
    const facts = analyzeMove(AFTER_E4, 'Nc6')
    expect(explainer.narrateNow(facts, { viewer: 'w', opponentName: 'Calmo' }).text).toBe('O Calmo desenvolveu o Cavalo para c6.')
    expect(explainer.narrateNow(facts, { viewer: 'w' }).text).toBe('As Pretas desenvolveram o Cavalo para c6.')
    const mate = explainer.narrateNow(analyzeMove(FOOLS_G4, 'Qh4#'), { viewer: 'w', opponentName: 'Calmo' })
    expect(mate.text).toBe('Xeque-mate: o Calmo venceu com a Dama em h4. Vale rever os últimos lances: cada partida ensina algo novo.')
  })

  it('tells the opponent’s capture in words', () => {
    const msg = explainer.narrateNow(analyzeMove('4k3/8/8/8/1p6/2N5/8/4K3 b - - 0 1', 'bxc3'), { viewer: 'w' })
    expect(msg.text).toBe('As Pretas capturaram seu Cavalo em c3 com o Peão.')
    expect(msg.why).toBe('O Cavalo vale 3 pontos.')
  })

  it('a capture with check says the check', () => {
    const facts = analyzeMove(ITALIAN, 'Bxf7+')
    const theirs = explainer.narrateNow(facts, { viewer: 'b' })
    expect(theirs.text).toBe(
      'As Brancas capturaram seu Peão em f7 com o Bispo e deram xeque: proteja seu Rei. Oportunidade: o Bispo das Brancas em f7 ficou pendurado.',
    )
    expect(theirs.why).toBe('O Peão vale 1 ponto. Seu Rei em e8 pode capturá-lo, e nenhuma peça das Brancas o defende.')
    expect(theirs.terms).toEqual(expect.arrayContaining(['xeque', 'peca-pendurada']))
    const mine = explainer.narrateNow(facts, { viewer: 'w' })
    expect(mine.text).toBe('Você capturou um Peão em f7 com o Bispo e deu xeque. Atenção: seu Bispo em f7 ficou pendurado.')
    expect(mine.tone).toBe('warning')
  })

  it('warns the viewer about a piece left hanging by their own move, without praise', () => {
    const msg = explainer.narrateNow(analyzeMove(E4E5, 'Ba6'), { viewer: 'w' })
    expect(msg.text).toBe('Você jogou o Bispo para a6. Atenção: seu Bispo em a6 ficou pendurado.')
    expect(msg.why).toBe('O Peão das Pretas em b7 pode capturar seu Bispo, e nenhuma peça sua o defende.')
    expect(msg.tone).toBe('warning')
    expect(msg.terms).toContain('peca-pendurada')
  })

  it('an even trade is a trade, not a piece left hanging', () => {
    const qgd = 'rnbqkbnr/ppp2ppp/4p3/3p4/2PP4/8/PP2PPPP/RNBQKBNR w KQkq - 0 3'
    const mine = explainer.narrateNow(analyzeMove(qgd, 'cxd5'), { viewer: 'w' })
    expect(mine.text).toBe('Você capturou um Peão em d5 com o Peão.')
    expect(mine.why).toBe('O Peão vale 1 ponto. Se as Pretas capturarem de volta em d5, a troca fica equilibrada.')
    const theirs = explainer.narrateNow(analyzeMove(qgd, 'cxd5'), { viewer: 'b' })
    expect(theirs.text).toBe('As Brancas capturaram seu Peão em d5 com o Peão. Você pode capturar de volta em d5 com seu Peão.')
    // Bishop for Knight: the threat on the Queen waits for the recapture.
    const bxf6 = analyzeMove('rnbqkb1r/ppp2ppp/4pn2/3p2B1/2PP4/2N5/PP2PPPP/R2QKBNR w KQkq - 2 4', 'Bxf6')
    expect(explainer.narrateNow(bxf6, { viewer: 'w' }).text).toBe('Você capturou um Cavalo em f6 com o Bispo.')
    expect(explainer.narrateNow(bxf6, { viewer: 'b' }).text).toBe(
      'As Brancas capturaram seu Cavalo em f6 com o Bispo. Você pode capturar de volta em f6 com seu Peão.',
    )
    for (const [fen, san] of [
      [qgd, 'cxd5'],
      ['r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 4', 'Bxc6'],
      ['rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'exd5'],
    ]) {
      for (const viewer of ['w', 'b'] as const) {
        expect(explainer.narrateNow(analyzeMove(fen, san), { viewer }).text).not.toMatch(/pendurad/)
      }
    }
  })

  it('never offers a "poisoned" piece whose capture allows a checkmate in one', () => {
    const msg = explainer.narrateNow(analyzeMove('3r2k1/5ppp/2b5/8/8/8/P4PPP/1R4K1 b - - 0 1', 'Bb5'), { viewer: 'w' })
    expect(msg.text).toBe('As Pretas jogaram o Bispo para b5.')
  })

  it('announces a fork with the attacked pieces, grouping pieces of the same kind', () => {
    const mine = explainer.narrateNow(analyzeMove(FORK_CHECK, 'Nc7+'), { viewer: 'w' })
    expect(mine.text).toBe('Garfo: seu Cavalo em c7 ataca a Torre e o Rei ao mesmo tempo.')
    expect(mine.why).toBe('O Rei das Pretas fica em xeque e a Torre em a8 vale mais que o Cavalo.')
    expect(mine.terms).toEqual(expect.arrayContaining(['garfo', 'xeque']))
    expect(mine.tone).toBe('praise')
    const theirs = explainer.narrateNow(analyzeMove(FORK_ROOKS, 'Nc7'), { viewer: 'b' })
    expect(theirs.text).toBe('Garfo: o Cavalo das Brancas em c7 ataca suas duas Torres ao mesmo tempo.')
    expect(theirs.tone).toBe('warning')
    expect(theirs.why).toBe('Suas Torres em a8 e e8 valem mais que o Cavalo.')
    expect(explainer.narrateNow(analyzeMove(FORK_ROOKS, 'Nc7'), { viewer: 'w' }).text).toBe(
      'Garfo: seu Cavalo em c7 ataca as duas Torres ao mesmo tempo.',
    )
  })

  it('no praise for a move the engine judged red: the fork is not celebrated', () => {
    const msg = explainer.narrateNow(analyzeMove(FORK_CHECK, 'Nc7+'), { viewer: 'w', light: 'bad' })
    expect(msg.text).not.toMatch(/Garfo|Boa/)
    expect(msg.text).toBe('Xeque: seu Cavalo em c7 ataca o Rei das Pretas. Atenção: segundo o motor, havia lances bem melhores nesta posição.')
    expect(msg.tone).toBe('warning')
  })

  it('praises the viewer’s castling only when no fact says otherwise', () => {
    expect(explainer.narrateNow(analyzeMove(ITALIAN, 'O-O'), { viewer: 'w', light: 'good' }).text).toBe(
      'Você fez o roque: seu Rei ficou mais protegido e a Torre entrou no jogo.',
    )
    expect(explainer.narrateNow(analyzeMove(CASTLE_CHECK, 'O-O'), { viewer: 'w' }).text).toBe(
      'Você fez o roque e deu xeque: seu Rei ficou mais protegido e a Torre entrou no jogo.',
    )
    // It allows a mate in one (chess.js sees Qh2#).
    const mated = explainer.narrateNow(analyzeMove(CASTLE_INTO_MATE, 'O-O'), { viewer: 'w', opponentName: 'Calmo' })
    expect(mated.text).toBe('Você fez o roque. Cuidado: agora o Calmo pode dar xeque-mate com a Dama em h2.')
    expect(mated.why).toBe('Depois do seu lance, a Dama do Calmo vai para h2 e dá xeque, e seu Rei não tem como escapar.')
    expect(mated.tone).toBe('danger')
    expect(mated.terms).toEqual(['roque', 'xeque-mate'])
    // It leaves a piece hanging.
    const hanging = explainer.narrateNow(analyzeMove(CASTLE_HANGS, 'O-O'), { viewer: 'w' })
    expect(hanging.text).toBe('Você fez o roque. Atenção: seu Bispo em e2 ficou pendurado.')
    expect(hanging.tone).toBe('warning')
    // The engine judged it red.
    expect(explainer.narrateNow(analyzeMove(ITALIAN, 'O-O'), { viewer: 'w', light: 'bad' }).text).toBe(
      'Você fez o roque. Atenção: segundo o motor, havia lances bem melhores nesta posição.',
    )
    expect(explainer.narrateNow(analyzeMove(CASTLE_CHECK, 'O-O'), { viewer: 'w', light: 'bad' }).text).toBe(
      'Você fez o roque e deu xeque. Atenção: segundo o motor, havia lances bem melhores nesta posição.',
    )
  })

  it('says the opponent castled to protect the King only when no fact says otherwise', () => {
    expect(explainer.narrateNow(analyzeMove(ITALIAN, 'O-O'), { viewer: 'b' }).text).toBe('As Brancas fizeram o roque para proteger o Rei.')
    // It allows a mate in one (Qh7#): the King is not protected, so no purpose is claimed.
    expect(explainer.narrateNow(analyzeMove(THEY_CASTLE_INTO_MATE, 'O-O'), { viewer: 'w', opponentName: 'Calmo' }).text).toBe(
      'O Calmo fez o roque.',
    )
    expect(explainer.narrateNow(analyzeMove(THEY_CASTLE_HANGS, 'O-O'), { viewer: 'w' }).text).toBe(
      'As Pretas fizeram o roque. Oportunidade: o Bispo das Pretas em e7 ficou pendurado.',
    )
  })

  it('says the mate the viewer’s own move allows, even without the engine (chess.js)', () => {
    const msg = explainer.narrateNow(analyzeMove(FOOLS, 'g4'), { viewer: 'w', opponentName: 'Calmo' })
    expect(msg.text).toBe('Você jogou o Peão para g4. Cuidado: agora o Calmo pode dar xeque-mate com a Dama em h4.')
    expect(msg.why).toBe('Depois do seu lance, a Dama do Calmo vai para h4 e dá xeque, e seu Rei não tem como escapar.')
    expect(msg.tone).toBe('danger')
  })

  it('uses the engine threat when the opponent threatens mate, in words', () => {
    const facts = analyzeMove('rnbqkbnr/pppppppp/8/8/8/5P2/PPPPP1PP/RNBQKBNR b KQkq - 0 1', 'e5')
    const msg = explainer.narrateNow(facts, { viewer: 'w', threat: { san: 'Qh4#', uci: 'd8h4', piece: 'q', mateIn: 1 } })
    expect(msg.text).toBe('As Pretas jogaram o Peão para e5, disputando o centro. Cuidado: as Pretas ameaçam dar xeque-mate com a Dama em h4.')
    expect(msg.why).toBe('Se as Pretas pudessem jogar de novo agora, a Dama iria para h4 e daria xeque-mate.')
    expect(msg.tone).toBe('danger')
  })

  it('names a longer forced mate and where it starts', () => {
    const msg = explainer.narrateNow(analyzeMove(BEFORE_QH5, 'Qh5'), {
      viewer: 'b',
      threat: { san: 'Qxf7+', uci: 'h5f7', piece: 'q', capture: { piece: 'p', color: 'b', square: 'f7' }, mateIn: 3 },
    })
    expect(msg.text).toBe(
      'As Brancas jogaram a Dama para h5. Cuidado: as Brancas ameaçam um xeque-mate em 3 lances, que começa com a Dama em f7.',
    )
    expect(msg.why).toBe('Se as Brancas pudessem jogar de novo agora, a Dama capturaria seu Peão em f7 e começaria um xeque-mate em 3 lances.')
  })

  it('explains a material threat found by the engine', () => {
    const msg = explainer.narrateNow(analyzeMove(BEFORE_QH5, 'Qh5'), {
      viewer: 'b',
      threat: { san: 'Qxe5+', uci: 'h5e5', piece: 'q', wins: { piece: 'p', color: 'b', square: 'e5' }, gain: 1 },
    })
    expect(msg.text).toBe('As Brancas jogaram a Dama para h5. Cuidado: as Brancas ameaçam capturar seu Peão em e5.')
    expect(msg.why).toBe('Se as Brancas pudessem jogar de novo agora, a Dama capturaria seu Peão em e5 e ganhariam 1 ponto.')
  })

  it('tells the mate the viewer’s own move threatens', () => {
    const after = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3'
    const msg = explainer.narrateNow(analyzeMove(BEFORE_QH5, 'Qh5'), { viewer: 'w', threat: mateInOneThreat(after) })
    expect(msg.text).toBe('Você jogou a Dama para h5. Agora você ameaça dar xeque-mate com a Dama em f7.')
    expect(msg.why).toBe('Se você pudesse jogar de novo agora, a Dama capturaria o Peão em f7 e daria xeque-mate.')
    expect(msg.terms).toContain('xeque-mate')
  })

  it('a check against the viewer asks for the King’s protection', () => {
    const facts = analyzeMove('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'Ra8+')
    const theirs = explainer.narrateNow(facts, { viewer: 'b', opponentName: 'Calmo' })
    expect(theirs.text).toBe('Xeque: a Torre do Calmo em a8 ataca seu Rei, e você precisa protegê-lo agora.')
    expect(theirs.tone).toBe('warning')
    expect(explainer.narrateNow(facts, { viewer: 'w' }).text).toBe('Xeque: sua Torre em a8 ataca o Rei das Pretas.')
  })

  it('celebrates checkmate and explains stalemate, without notation', () => {
    expect(explainer.narrateNow(analyzeMove(FOOLS_G4, 'Qh4#'), { viewer: 'b' }).text).toBe(
      'Xeque-mate com a Dama em h4: você venceu a partida!',
    )
    const stalemate = analyzeMove('k7/2K5/8/8/8/8/8/1Q6 w - - 0 1', 'Qb6')
    expect(explainer.narrateNow(stalemate, { viewer: 'w', opponentName: 'Calmo' }).text).toBe(
      'Empate por afogamento: o Calmo não está em xeque, mas não tem nenhum lance permitido.',
    )
    expect(explainer.narrateNow(stalemate, { viewer: 'b' }).text).toBe(
      'Empate por afogamento: você não está em xeque, mas não tem nenhum lance permitido.',
    )
  })
})

describe('TemplateExplainer.warn', () => {
  it('explains an allowed mate with the reply, in words', () => {
    const facts = analyzeMove(FOOLS, 'g4', { bestScore: { kind: 'cp', value: -60 }, moveScore: { kind: 'mate', moves: -1 }, pv: ['g2g4', 'd8h4'] })
    const msg = explainer.warnNow(facts)
    expect(msg.text).toBe('Depois desse lance, as Pretas dão xeque-mate com a Dama em h4. Escolha outro lance para proteger seu Rei.')
    expect(msg.why).toBe('Se o seu Peão for para g4, a Dama das Pretas vai para h4 e dá xeque, e seu Rei não tem como escapar.')
    expect(msg.tone).toBe('danger')
  })

  it('explains material lost along the engine line, and why, from the facts', () => {
    const msg = explainer.warnNow(analyzeMove(QXD5, 'Qxd5', QXD5_ENGINE))
    expect(msg.text).toBe('Se a sua Dama capturar o Peão em d5, o Cavalo das Pretas captura a Dama. No fim das trocas, você perderia cerca de 8 pontos.')
    expect(msg.why).toBe('Em d5, sua Dama fica atacada pelo Cavalo das Pretas em f6 e sem nenhuma defesa. A Dama vale 9 pontos, e o Peão que ela captura vale 1 ponto.')
    expect(explainer.warnNow(analyzeMove(QXD5, 'Qxd5', QXD5_ENGINE), { opponentName: 'Calmo' }).text).toBe(
      'Se a sua Dama capturar o Peão em d5, o Cavalo do Calmo captura a Dama. No fim das trocas, você perderia cerca de 8 pontos.',
    )
  })

  it('explains a piece lost to the engine’s reply', () => {
    const facts = analyzeMove(E4E5, 'f1a6', {
      bestScore: { kind: 'cp', value: 40 },
      bestMove: 'g1f3',
      moveScore: { kind: 'cp', value: -260 },
      pv: ['f1a6', 'b7a6', 'g1f3'],
    })
    const msg = explainer.warnNow(facts)
    expect(msg.text).toBe('Se o seu Bispo for para a6, o Peão das Pretas captura o Bispo.')
    expect(msg.why).toBe('Em a6, seu Bispo fica atacado pelo Peão das Pretas em b7 e sem nenhuma defesa. O Bispo vale 3 pontos.')
  })

  it('says when the engine line wins part of the material back, so the total never contradicts the piece value', () => {
    const facts = analyzeMove(E4E5, 'f1a6', {
      bestScore: { kind: 'cp', value: 40 },
      bestMove: 'g1f3',
      moveScore: { kind: 'cp', value: -200 },
      pv: ['f1a6', 'b8a6', 'g1f3', 'a6c5', 'f3e5'],
    })
    const msg = explainer.warnNow(facts, { opponentName: 'Calmo' })
    expect(msg.text).toBe(
      'Se o seu Bispo for para a6, o Cavalo do Calmo captura o Bispo. Na sequência que o motor calculou, você recupera uma parte depois, mas ainda perde cerca de 2 pontos.',
    )
    expect(msg.why).toBe('Em a6, seu Bispo fica atacado pelo Cavalo do Calmo em b8 e sem nenhuma defesa. O Bispo vale 3 pontos.')
  })

  it('explains a hanging piece without engine data', () => {
    const msg = explainer.warnNow(analyzeMove(E4E5, 'Ba6'))
    expect(msg.text).toBe('Esse lance deixa seu Bispo em a6 pendurado. As Pretas podem capturá-lo e ganhar 3 pontos.')
  })

  it('a stalemating move is a draw by afogamento, never a matter of points', () => {
    const first = explainer.warnNow(
      analyzeMove('k7/2K5/8/8/8/8/8/1Q6 w - - 0 1', 'b1b6', { bestScore: { kind: 'mate', moves: 2 }, moveScore: { kind: 'cp', value: 0 }, pv: ['b1b6'] }),
    )
    expect(first.text).toBe(
      'Esse lance deixa o Rei das Pretas afogado, e a partida termina empatada. Aqui existe um xeque-mate em 2 lances: tente encontrá-lo!',
    )
    expect(first.why).toBe('Depois desse lance, as Pretas não estariam em xeque, mas não teriam nenhum lance permitido.')
    expect(first.terms).toEqual(['afogamento'])
    const second = explainer.warnNow(
      analyzeMove('3k4/8/3K4/8/8/8/8/7Q w - - 0 1', 'h1c6', { bestScore: { kind: 'mate', moves: 1 }, moveScore: { kind: 'cp', value: 0 }, pv: ['h1c6'] }),
    )
    expect(second.text).toMatch(/^Esse lance deixa o Rei das Pretas afogado, e a partida termina empatada\./)
    for (const msg of [first, second]) expect(`${msg.text} ${msg.why}`).not.toMatch(/pontos?/)
  })

  it('never starts with "Cuidado:" again: the warning dialog title already says it', () => {
    const allowsMate = explainer.warnNow(analyzeMove(FOOLS, 'g4', { bestScore: { kind: 'cp', value: -60 }, moveScore: { kind: 'mate', moves: -1 }, pv: ['g2g4'] }))
    expect(allowsMate.text).toMatch(/^Depois desse lance, as Pretas conseguem forçar um xeque-mate em 1 lance\./)
    const draw = explainer.warnNow(analyzeMove('4k3/8/8/8/8/8/3r4/4K3 w - - 0 1', 'Kxd2'))
    expect(draw.text).toBe('Com esse lance, a partida termina empatada.')
    const mated = explainer.warnNow(
      analyzeMove(FOOLS, 'g4', { bestScore: { kind: 'cp', value: -60 }, moveScore: { kind: 'mate', moves: -1 }, pv: ['g2g4', 'd8h4'] }),
    )
    const stalemate = explainer.warnNow(analyzeMove('k7/2K5/8/8/8/8/8/1Q6 w - - 0 1', 'b1b6'))
    for (const msg of [allowsMate, draw, mated, stalemate]) expect(msg.text).not.toMatch(/cuidado/i)
  })

  it('a missed mate in one is said as a mate, never as hundreds of points', () => {
    // Rd8# mates at once; h3 keeps about 8 points of advantage (the old text said "991,6 pontos").
    const fen = '7k/6pp/8/8/8/8/5PPP/3R2K1 w - - 0 1'
    for (const [uci, score] of [['h2h3', 838], ['g1f1', 840], ['d1e1', 845]] as const) {
      const msg = explainer.warnNow(
        analyzeMove(fen, uci, { bestScore: { kind: 'mate', moves: 1 }, bestMove: 'd1d8', moveScore: { kind: 'cp', value: score }, pv: [uci, 'h7h6'] }),
      )
      expect(msg.text).toBe('Aqui existe um xeque-mate em 1 lance para você, e esse lance deixa a chance passar. Que tal procurar outro caminho?')
      expect(`${msg.text} ${msg.why ?? ''}`).not.toMatch(/\d+,\d|pontos?/)
      expectPlain(msg)
    }
  })

  it('a generic warning gives the engine’s verdict in words', () => {
    const msg = explainer.warnNow(
      analyzeMove(START, 'g1h3', { bestScore: { kind: 'cp', value: 30 }, bestMove: 'e2e4', moveScore: { kind: 'cp', value: -250 }, pv: ['g1h3', 'd7d5'] }),
    )
    expect(msg.text).toBe('Segundo o motor, esse lance deixa sua posição cerca de 2,8 pontos pior do que o melhor lance. Que tal procurar outro caminho?')
    expect(msg.why).toBe('Depois desse lance, o motor espera que as Pretas respondam com o Peão em d5.')
  })
})

describe('TemplateExplainer.hint', () => {
  it('gives the best move in words with one reason', () => {
    const msg = explainer.hintNow(analyzeMove(FORK_CHECK, 'Nc7+'))
    expect(msg.text).toBe('Dica: leve seu Cavalo para c7 para fazer um garfo, atacando a Torre e o Rei ao mesmo tempo.')
    expect(msg.why).toBe('O Rei das Pretas fica em xeque e a Torre em a8 vale mais que o Cavalo.')
  })

  it('is one natural sentence whose only colon follows "Dica"', () => {
    const hint = (fen: string, move: string, engine?: Parameters<typeof analyzeMove>[2]) =>
      explainer.hintNow(analyzeMove(fen, move, engine)).text
    const cases: Array<[string, string]> = [
      [hint(FOOLS_G4, 'Qh4#'), 'Dica: leve sua Dama para h4 e dê xeque-mate!'],
      [hint(BACK_RANK, 'Re8+', BACK_RANK_ENGINE), 'Dica: leve sua Torre para e8 para começar um xeque-mate em 2 lances.'],
      [hint(FORK_ROOKS, 'Nc7'), 'Dica: leve seu Cavalo para c7 para fazer um garfo, atacando as duas Torres ao mesmo tempo.'],
      [hint(RUY, 'Ba4'), 'Dica: tire seu Bispo do perigo e leve-o para a4.'],
      [hint(ITALIAN, 'O-O'), 'Dica: faça o roque para deixar seu Rei mais seguro e colocar a Torre no jogo.'],
      [hint(START, 'Nc3'), 'Dica: leve seu Cavalo para c3, um lance de desenvolvimento que coloca mais uma peça no jogo.'],
      [hint(ROOK, 'Ra8+'), 'Dica: leve sua Torre para a8 e dê xeque, obrigando as Pretas a proteger o Rei.'],
      [hint(ROOK, 'Ra2'), 'Dica: leve sua Torre para a2, o lance que o motor considera mais forte aqui.'],
      // A promotion takes two steps: what the move also does joins the same list.
      [hint('6k1/4P3/6K1/8/8/8/8/8 w - - 0 1', 'e7e8q'), 'Dica: avance o Peão para e8, promova-o a Dama e dê xeque-mate!'],
      [
        hint('3r2k1/4P3/8/8/8/8/8/4K3 w - - 0 1', 'e7d8q'),
        'Dica: capture a Torre em d8 com o Peão, promova-o a Dama e dê xeque, sem perder nada em troca.',
      ],
      [hint(PROMOTION_CHECK, 'e7e8q'), 'Dica: avance o Peão para e8, promova-o a Dama e dê xeque.'],
      [hint(PROMOTION_ESCAPES, 'e7e8q'), 'Dica: avance o Peão para e8 e promova-o a Dama.'],
    ]
    for (const [text, expected] of cases) {
      expect(text).toBe(expected)
      expect(sentences(text)).toHaveLength(1)
      expect(colons(text)).toBe(1)
    }
  })

  it('a Pawn that escapes by promoting is told as a promotion, not as a piece taken out of danger', () => {
    // The facts flag a rescue, but the piece in danger was the Pawn, never the new Queen.
    const facts = analyzeMove(PROMOTION_ESCAPES, 'e7e8q')
    expect(facts.rescued).toBeDefined()
    const msg = explainer.hintNow(facts)
    expect(msg.text).toBe('Dica: avance o Peão para e8 e promova-o a Dama.')
    expect(msg.why).toBe('Uma Dama vale 9 pontos, e o Peão vale só 1.')
    expect(msg.terms).toEqual(['promocao'])
  })

  it('promises a safer King after the hinted castling only when it allows no mate', () => {
    const safer = 'Dica: faça o roque para deixar seu Rei mais seguro e colocar a Torre no jogo.'
    expect(explainer.hintNow(analyzeMove(ITALIAN, 'O-O')).text).toBe(safer)
    // A gambit: the e4 Pawn hangs after 4.O-O, but the King really is safer on g1.
    const gambit = analyzeMove(TWO_KNIGHTS, 'O-O')
    expect(gambit.hangingAfter.map((piece) => piece.square)).toEqual(['e4'])
    expect(explainer.hintNow(gambit).text).toBe(safer)
    // In a lost position the engine's best move can be a castling that still allows a mate
    // (the hint gets the best move's score as the move's score).
    const lost = analyzeMove(CASTLE_INTO_MATE, 'e1g1', {
      bestScore: { kind: 'mate', moves: -1 },
      moveScore: { kind: 'mate', moves: -1 },
      pv: ['e1g1', 'f4h2'],
    })
    expect(lost.allowsMate).toEqual({ inMoves: 1 })
    const msg = explainer.hintNow(lost)
    expect(msg.text).toBe('Dica: faça o roque, o lance que o motor considera mais forte aqui.')
    expect(msg.why).toBe('No roque, o Rei vai para g1 e a Torre, para f1.')
    expect(msg.terms).toEqual(['roque'])
  })

  it('mentions a free capture', () => {
    const msg = explainer.hintNow(analyzeMove('4k3/8/3p4/4N3/8/8/8/4K3 b - - 0 1', 'dxe5'))
    expect(msg.text).toBe('Dica: capture o Cavalo em e5 com seu Peão, sem perder nada em troca.')
  })

  it('says when the engine expects the captured material to come back later', () => {
    // 1.e4 e5 2.Nf3 Nf6: 3.Nxe5 wins a pawn, but 3...d6 4.Nf3 Nxe4 takes one back.
    const petrov = 'rnbqkb1r/pppp1ppp/5n2/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3'
    const facts = analyzeMove(petrov, 'Nxe5', {
      bestScore: { kind: 'cp', value: 30 },
      moveScore: { kind: 'cp', value: 30 },
      pv: ['f3e5', 'd7d6', 'e5f3', 'f6e4'],
    })
    const msg = explainer.hintNow(facts)
    expect(msg.text).toBe('Dica: capture o Peão em e5 com seu Cavalo.')
    expect(msg.why).toBe(
      'O Peão vale 1 ponto. Na sequência que o motor calculou, as Pretas recuperam esse material depois, mas o motor ainda prefere esse lance.',
    )
    // Without the engine's line there is no sequence to talk about.
    const lineless = analyzeMove(petrov, 'Nxe5', { bestScore: { kind: 'cp', value: 30 }, moveScore: { kind: 'cp', value: 30 }, pv: ['f3e5'] })
    expect(explainer.hintNow(lineless).why).toBe('O Peão vale 1 ponto.')
    // A line that ends in a mate against you is no material story: Qxe1 is forced, then Qxg2#.
    const mated = analyzeMove('6k1/8/8/4Q3/6q1/7p/6PP/4r2K w - - 0 1', 'Qxe1', {
      bestScore: { kind: 'mate', moves: -1 },
      moveScore: { kind: 'mate', moves: -1 },
      pv: ['e5e1', 'g4g2'],
    })
    expect(explainer.hintNow(mated).why).toBe('A Torre vale 5 pontos.')
    // A capture that promotes: its gain is more than the captured piece, so no net figure.
    const promotes = analyzeMove('3r4/1k2P3/8/2n3K1/8/8/8/8 w - - 0 1', 'e7d8q', {
      bestScore: { kind: 'cp', value: 0 },
      moveScore: { kind: 'cp', value: 0 },
      pv: ['e7d8q', 'c5e6', 'g5f5', 'e6d8', 'f5e5'],
    })
    expect(explainer.hintNow(promotes).why).toBe('A Torre vale 5 pontos.')
    // Against the computer, with its name: a pawn comes back for the Knight, you still come out ahead.
    const knight = analyzeMove('4k3/8/8/3nb3/8/8/1P6/3QK3 w - - 0 1', 'Qxd5', {
      bestScore: { kind: 'cp', value: 250 },
      moveScore: { kind: 'cp', value: 250 },
      pv: ['d1d5', 'e5b2', 'e1e2'],
    })
    const calmo = explainer.hintNow(knight, { opponentName: 'Calmo' })
    expect(calmo.text).toBe('Dica: capture o Cavalo em d5 com sua Dama.')
    expect(calmo.why).toBe(
      'O Cavalo vale 3 pontos. Na sequência que o motor calculou, o Calmo recupera 1 ponto depois, e você ainda sai ganhando 2 pontos.',
    )
  })

  it('says the mate the hinted move threatens', () => {
    const facts = analyzeMove(BEFORE_BC4, 'f1c4', {
      bestScore: { kind: 'cp', value: 60 },
      bestMove: 'f1c4',
      moveScore: { kind: 'cp', value: 60 },
      pv: ['f1c4', 'g7g6'],
    })
    const msg = explainer.hintNow(facts, { threat: mateThreatAfter(BEFORE_BC4, 'f1c4') })
    expect(msg.text).toBe('Dica: leve seu Bispo para c4 para ameaçar dar xeque-mate com a Dama em f7.')
    expect(msg.why).toBe('Se você pudesse jogar de novo depois desse lance, a Dama capturaria o Peão em f7 e daria xeque-mate.')
    expect(msg.terms).toContain('xeque-mate')
  })

  it('names the computer with singular verbs', () => {
    const facts = analyzeMove(ROOK, 'Ra8+', {
      bestScore: { kind: 'cp', value: 900 },
      moveScore: { kind: 'cp', value: 900 },
      pv: ['a1a8', 'e8e7'],
    })
    expect(explainer.hintNow(facts, { opponentName: 'Calmo' }).text).toBe('Dica: leve sua Torre para a8 e dê xeque, obrigando o Calmo a proteger o Rei.')
    expect(explainer.hintNow(facts).text).toBe('Dica: leve sua Torre para a8 e dê xeque, obrigando as Pretas a proteger o Rei.')
    const free = analyzeMove('4k3/8/3p4/4N3/8/8/8/4K3 b - - 0 1', 'dxe5')
    expect(explainer.hintNow(free, { opponentName: 'Calmo' }).why).toBe(
      'O Cavalo vale 3 pontos, e o motor não vê como o Calmo recupere esse material logo em seguida.',
    )
    expect(explainer.hintNow(free).why).toBe('O Cavalo vale 3 pontos, e o motor não vê como as Brancas recuperem esse material logo em seguida.')
  })

  it('falls back to an honest generic reason', () => {
    const msg = explainer.hintNow(analyzeMove(ROOK, 'Ra2'))
    expect(msg.text).toBe('Dica: leve sua Torre para a2, o lance que o motor considera mais forte aqui.')
  })
})

describe('TemplateExplainer: every message is plain words in at most two sentences, with one colon at most in each', () => {
  const players = [{}, { opponentName: 'Calmo' }]
  const narrations: Array<[string, string]> = [
    [START, 'Nf3'],
    [AFTER_E4, 'Nc6'],
    [E4E5, 'Ba6'],
    [E4E5, 'Nf3'],
    [ITALIAN, 'Bxf7+'],
    [ITALIAN, 'O-O'],
    [FORK_CHECK, 'Nc7+'],
    [FORK_ROOKS, 'Nc7'],
    [QXD5, 'Qxd5'],
    [FOOLS, 'g4'],
    [FOOLS_G4, 'Qh4#'],
    [BEFORE_QH5, 'Qh5'],
    ['8/4P3/8/8/8/8/k7/4K3 w - - 0 1', 'e8=Q'],
    ['4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'Ra8+'],
    ['4k3/8/8/3Pp3/8/8/8/4K3 w - e6 0 1', 'dxe6'],
    ['k7/2K5/8/8/8/8/8/1Q6 w - - 0 1', 'Qb6'],
    ['rnbqkbnr/ppp2ppp/4p3/3p4/2PP4/8/PP2PPPP/RNBQKBNR w KQkq - 0 3', 'cxd5'],
    [CASTLE_INTO_MATE, 'O-O'],
    [CASTLE_HANGS, 'O-O'],
    [CASTLE_CHECK, 'O-O'],
    [THEY_CASTLE_INTO_MATE, 'O-O'],
    [THEY_CASTLE_HANGS, 'O-O'],
    [RUY, 'Ba4'],
    [BACK_RANK, 'Re8+'],
  ]

  it('narrations, for both players, with and without engine context', () => {
    for (const [fen, san] of narrations) {
      const facts = analyzeMove(fen, san)
      for (const viewer of ['w', 'b'] as const) {
        for (const names of players) {
          for (const light of [undefined, 'good', 'bad'] as const) {
            expectPlain(explainer.narrateNow(facts, { viewer, light, ...names }))
          }
          expectPlain(explainer.narrateNow(facts, { viewer, threat: { san: 'Qxf7+', uci: 'h5f7', mateIn: 2 }, ...names }))
        }
      }
    }
  })

  it('warnings and hints', () => {
    const engineCases: Array<[string, string, Parameters<typeof analyzeMove>[2]]> = [
      [QXD5, 'd2d5', QXD5_ENGINE],
      [FOOLS, 'g2g4', { bestScore: { kind: 'cp', value: -60 }, moveScore: { kind: 'mate', moves: -1 }, pv: ['g2g4', 'd8h4'] }],
      [FOOLS, 'g2g4', { bestScore: { kind: 'cp', value: -60 }, moveScore: { kind: 'mate', moves: -3 }, pv: ['g2g4', 'd7d5', 'e2e3'] }],
      [E4E5, 'f1a6', { bestScore: { kind: 'cp', value: 40 }, moveScore: { kind: 'cp', value: -260 }, pv: ['f1a6', 'b7a6'] }],
      [START, 'g1h3', { bestScore: { kind: 'cp', value: 30 }, moveScore: { kind: 'cp', value: -250 }, pv: ['g1h3', 'd7d5'] }],
      [START, 'g1h3', { bestScore: { kind: 'mate', moves: 3 }, moveScore: { kind: 'cp', value: 100 }, pv: ['g1h3'] }],
      ['k7/2K5/8/8/8/8/8/1Q6 w - - 0 1', 'b1b6', { bestScore: { kind: 'mate', moves: 2 }, moveScore: { kind: 'cp', value: 0 }, pv: ['b1b6'] }],
      [FORK_CHECK, 'b5c7', { bestScore: { kind: 'cp', value: 500 }, moveScore: { kind: 'cp', value: 500 }, pv: ['b5c7', 'e8d8', 'c7a8'] }],
      [BEFORE_BC4, 'f1c4', { bestScore: { kind: 'cp', value: 60 }, moveScore: { kind: 'cp', value: 60 }, pv: ['f1c4'] }],
      [ITALIAN, 'e1g1', { bestScore: { kind: 'cp', value: 30 }, moveScore: { kind: 'cp', value: 30 }, pv: ['e1g1'] }],
      ['8/4P3/8/8/8/8/k7/4K3 w - - 0 1', 'e7e8q', { bestScore: { kind: 'cp', value: 900 }, moveScore: { kind: 'cp', value: 900 }, pv: ['e7e8q'] }],
      [FOOLS_G4, 'd8h4', { bestScore: { kind: 'mate', moves: 1 }, moveScore: { kind: 'mate', moves: 1 }, pv: ['d8h4'] }],
      // Every kind of hint: a mate in 2, a rescue, development, the center, a check, a quiet move,
      // promotions that also mate or capture with check, and a castling that allows a mate.
      [BACK_RANK, 'e2e8', BACK_RANK_ENGINE],
      [RUY, 'b5a4', { bestScore: { kind: 'cp', value: 30 }, moveScore: { kind: 'cp', value: 30 }, pv: ['b5a4', 'g8f6'] }],
      [START, 'b1c3', { bestScore: { kind: 'cp', value: 30 }, moveScore: { kind: 'cp', value: 20 }, pv: ['b1c3', 'd7d5'] }],
      [START, 'e2e4', { bestScore: { kind: 'cp', value: 30 }, moveScore: { kind: 'cp', value: 30 }, pv: ['e2e4', 'e7e5'] }],
      [ROOK, 'a1a8', { bestScore: { kind: 'cp', value: 900 }, moveScore: { kind: 'cp', value: 900 }, pv: ['a1a8', 'e8e7'] }],
      [ROOK, 'a1a2', { bestScore: { kind: 'cp', value: 900 }, moveScore: { kind: 'cp', value: 900 }, pv: ['a1a2', 'e8d7'] }],
      ['6k1/4P3/6K1/8/8/8/8/8 w - - 0 1', 'e7e8q', { bestScore: { kind: 'mate', moves: 1 }, moveScore: { kind: 'mate', moves: 1 }, pv: ['e7e8q'] }],
      ['3r2k1/4P3/8/8/8/8/8/4K3 w - - 0 1', 'e7d8q', { bestScore: { kind: 'cp', value: 900 }, moveScore: { kind: 'cp', value: 900 }, pv: ['e7d8q', 'g8g7'] }],
      [CASTLE_INTO_MATE, 'e1g1', { bestScore: { kind: 'cp', value: -900 }, moveScore: { kind: 'mate', moves: -1 }, pv: ['e1g1', 'f4h2'] }],
    ]
    for (const [fen, uci, engine] of engineCases) {
      const facts = analyzeMove(fen, uci, engine)
      for (const names of players) {
        expectPlain(explainer.warnNow(facts, names))
        expectPlain(explainer.hintNow(facts, names))
        expectPlain(explainer.hintNow(facts, { ...names, threat: mateThreatAfter(fen, uci) }))
      }
    }
  })
})

describe('TemplateExplainer.lesson (private summary)', () => {
  const base: GameLessonFacts = {
    player: 'w',
    movesPlayed: 20,
    analysedMoves: 0,
    goodMoves: 0,
    mistakesAvoided: 0,
    piecesLost: [],
    forks: [],
    developedPieces: 0,
  }
  const lesson = (facts: Partial<GameLessonFacts>) => explainer.lessonNow({ ...base, ...facts })

  it('a game lost by checkmate teaches the mate first', () => {
    const msg = lesson({
      mated: { moveNumber: 2, piece: 'q', to: 'h4', after: { moved: 'p', to: 'g4' } },
      piecesLost: [{ moveNumber: 1, san: 'f3', moved: 'p', to: 'f3', piece: 'p', square: 'e4' }],
    })
    expect(msg.text).toBe(
      'No lance 2, depois que seu Peão foi para g4, o adversário deu xeque-mate com a Dama em h4. Antes de cada lance, confira se o adversário consegue atacar o seu Rei.',
    )
    expect(msg.terms).toEqual(['xeque-mate'])
  })

  it('starts with the most instructive fact: a piece left hanging and lost', () => {
    const msg = lesson({
      piecesLost: [{ moveNumber: 12, san: 'Qd5', moved: 'q', to: 'd5', piece: 'q', square: 'd5' }],
      forks: [{ moveNumber: 9, san: 'Nc7+', attacker: 'n', to: 'c7', targets: ['k', 'r'] }],
    })
    expect(msg.text).toBe('No lance 12, sua Dama foi para d5, ficou pendurada e foi capturada. Antes de cada lance, confira se alguma peça sua fica sem defesa.')
    expect(msg.terms).toEqual(['peca-pendurada'])
    expect(lesson({ piecesLost: [{ moveNumber: 7, san: 'Ne5', moved: 'n', to: 'e5', piece: 'b', square: 'c4' }] }).text).toBe(
      'No lance 7, depois que seu Cavalo foi para e5, seu Bispo em c4 ficou pendurado e foi capturado. Antes de cada lance, confira se alguma peça sua fica sem defesa.',
    )
  })

  it('celebrates a fork, grouping pieces of the same kind', () => {
    expect(lesson({ forks: [{ moveNumber: 9, san: 'Nc7+', attacker: 'n', to: 'c7', targets: ['k', 'r'] }] }).text).toBe(
      'No lance 9, seu Cavalo em c7 fez um garfo: atacou o Rei e a Torre ao mesmo tempo. Procure lances assim: atacar duas peças de uma vez costuma ganhar material.',
    )
    expect(lesson({ forks: [{ moveNumber: 5, san: 'e5', attacker: 'p', to: 'e5', targets: ['n', 'n'] }] }).text).toContain(
      'seu Peão em e5 fez um garfo: atacou os dois Cavalos ao mesmo tempo',
    )
    expect(lesson({ forks: [{ moveNumber: 8, san: 'Nc7', attacker: 'n', to: 'c7', targets: ['r', 'r'] }] }).text).toContain('atacou as duas Torres')
  })

  it('values the mistakes avoided with the mentor', () => {
    expect(lesson({ mistakesAvoided: 1 }).text).toBe(
      'Você trocou de lance uma vez depois de um aviso do mentor. Parar para conferir antes de jogar é o hábito que mais ajuda a melhorar.',
    )
    expect(lesson({ mistakesAvoided: 3 }).text).toContain('3 vezes')
  })

  it('then mate, castling, development and the engine verdict, with honest fallbacks', () => {
    expect(lesson({ gaveMate: { moveNumber: 2, san: 'Qh4#', piece: 'q', to: 'h4' } }).text).toBe(
      'Você deu xeque-mate no lance 2, com a Dama em h4. Vale rever os lances que deixaram o Rei adversário sem saída.',
    )
    expect(lesson({ castled: { moveNumber: 4, side: 'king' } }).text).toBe(
      'Você fez o roque no lance 4 e deixou seu Rei mais protegido. Fazer o roque cedo é um ótimo hábito.',
    )
    expect(lesson({ developedPieces: 3 }).text).toContain('Você tirou 3 peças de casa')
    expect(lesson({ analysedMoves: 5, goodMoves: 3 }).text).toBe('O motor avaliou 5 lances seus: 3 foram bons. Cada partida ensina algo novo.')
    expect(lesson({ analysedMoves: 2, goodMoves: 2 }).text).toBe('O motor avaliou 2 lances seus: todos foram bons. Cada partida ensina algo novo.')
    expect(lesson({ analysedMoves: 4, goodMoves: 0 }).text).toMatch(/^Você jogou 20 lances nesta partida\./)
    expect(lesson({ movesPlayed: 0 }).text).toBe('Você ainda não fez nenhum lance nesta partida.')
  })

  it('every lesson is plain words in at most two sentences, with one colon at most in each', () => {
    const cases: Array<Partial<GameLessonFacts>> = [
      { analysedMoves: 5, goodMoves: 3 },
      { mated: { moveNumber: 4, piece: 'q', to: 'f7', after: { moved: 'n', to: 'f6' } } },
      { mated: { moveNumber: 1, piece: 'q', to: 'f7' } },
      { piecesLost: [{ moveNumber: 12, san: 'Qd5', moved: 'q', to: 'd5', piece: 'q', square: 'd5' }] },
      { forks: [{ moveNumber: 9, san: 'Nc7+', attacker: 'n', to: 'c7', targets: ['k', 'r'] }] },
      { mistakesAvoided: 2 },
      { gaveMate: { moveNumber: 2, san: 'Qh4#', piece: 'q', to: 'h4' } },
      { castled: { moveNumber: 4, side: 'queen' } },
      { developedPieces: 4 },
      { analysedMoves: 1, goodMoves: 1 },
      { movesPlayed: 1 },
    ]
    for (const facts of cases) expectPlain(lesson(facts))
  })
})
