import { describe, expect, it } from 'vitest'
import { squareLabel } from './squareLabel'

describe('squareLabel', () => {
  it('names the square and its piece in Portuguese', () => {
    expect(squareLabel({ square: 'e4', piece: { type: 'n', color: 'w' } })).toBe('e4, Cavalo branco')
    expect(squareLabel({ square: 'd8', piece: { type: 'q', color: 'b' } })).toBe('d8, Dama preta')
    expect(squareLabel({ square: 'e4' })).toBe('e4, vazia')
  })

  it('adds selection and legal-target suffixes', () => {
    expect(squareLabel({ square: 'g1', piece: { type: 'n', color: 'w' }, selected: true })).toBe(
      'g1, Cavalo branco, selecionada',
    )
    expect(squareLabel({ square: 'f3', target: true })).toBe('f3, vazia, lance possível')
    expect(squareLabel({ square: 'd5', piece: { type: 'p', color: 'b' }, target: true })).toBe(
      'd5, Peão preto, captura possível',
    )
  })

  it('describes the mentor halos and radar rings', () => {
    expect(squareLabel({ square: 'f3', target: true, halo: 'good' })).toBe('f3, vazia, lance possível, lance bom')
    expect(squareLabel({ square: 'f3', halo: 'ok' })).toBe('f3, vazia, lance razoável')
    expect(squareLabel({ square: 'f3', halo: 'bad' })).toBe('f3, vazia, lance arriscado')
    expect(squareLabel({ square: 'f3', halo: 'pending' })).toBe('f3, vazia, analisando')
    expect(squareLabel({ square: 'c2', piece: { type: 'q', color: 'w' }, ring: 'danger' })).toBe(
      'c2, Dama branca, em perigo',
    )
    expect(squareLabel({ square: 'a8', piece: { type: 'r', color: 'b' }, ring: 'opportunity' })).toBe(
      'a8, Torre preta, pode ser capturada com vantagem',
    )
    expect(squareLabel({ square: 'g4', piece: { type: 'b', color: 'b' }, ring: 'opportunity' })).toBe(
      'g4, Bispo preto, pode ser capturado com vantagem',
    )
  })

  it('announces a king in check', () => {
    expect(squareLabel({ square: 'e1', piece: { type: 'k', color: 'w' }, check: true })).toBe(
      'e1, Rei branco, em xeque',
    )
  })
})
