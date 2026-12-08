import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import viteConfig from '../../../vite.config.ts?raw'
import { AboutScreen } from './AboutScreen'

/** The GPLv3 text copied next to the Stockfish files by scripts/copy-stockfish.mjs. */
const BUNDLED_GPL = `${import.meta.env.BASE_URL}stockfish/COPYING.txt`

/** The license texts of the bundled dependencies, written by the build (build.license). */
const THIRD_PARTY_LICENSES = `${import.meta.env.BASE_URL}licencas-de-terceiros.txt`

afterEach(cleanup)

function renderAbout() {
  const onBack = vi.fn()
  render(<AboutScreen onBack={onBack} />)
  return onBack
}

const notice = () => screen.getByRole('complementary', { name: 'Aviso de licença do Stockfish (GPLv3)' })
const hrefs = (container: HTMLElement) => within(container).getAllByRole('link').map((link) => link.getAttribute('href'))
const credit = (name: string) => screen.getByRole('heading', { level: 3, name }).closest('li')!

describe('AboutScreen', () => {
  it('says what Xadrezverso is, its principle and its privacy promise', () => {
    renderAbout()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Sobre o Xadrezverso')
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
      'O que é',
      'O motor calcula, o mentor explica',
      'Sua ajuda é só sua',
      'Créditos e licenças',
    ])
    expect(screen.getByRole('link', { name: /Urbiverso/ }).getAttribute('href')).toBe('https://urbiverso.com.br')
    expect(screen.getByText('Cada jogador escolhe a própria ajuda, e o adversário nunca fica sabendo.')).toBeTruthy()
    expect(
      screen.getByText('Tudo é calculado no seu aparelho: suas partidas e suas ajudas não são enviadas para lugar nenhum.'),
    ).toBeTruthy()
    expect(screen.getByText('Não tem login nem conta. Suas escolhas ficam guardadas só neste navegador.')).toBeTruthy()
  })

  it('has the GPLv3 notice of Stockfish, with the license and the source code', () => {
    renderAbout()
    const text = notice().textContent ?? ''
    expect(text).toContain('Licença Pública Geral GNU, versão 3 (GNU GPLv3)')
    expect(text).toContain('Free Software Foundation')
    expect(text).toContain('sem nenhuma garantia')
    expect(hrefs(notice())).toEqual([
      'https://www.gnu.org/licenses/gpl-3.0.html',
      BUNDLED_GPL,
      'https://github.com/official-stockfish/Stockfish',
      'https://github.com/nmrugg/stockfish.js',
    ])
    expect(within(notice()).getByRole('link', { name: /Texto da licença GPLv3/ })).toBeTruthy()
    expect(within(notice()).getByRole('link', { name: /Código-fonte do Stockfish/ })).toBeTruthy()
  })

  it('links the copy of the license that ships with the Stockfish files, under the app base', () => {
    renderAbout()
    const copy = within(notice()).getByRole('link', { name: /Cópia da licença que acompanha o app/ })
    expect(copy.getAttribute('href')).toBe(BUNDLED_GPL)
    expect(BUNDLED_GPL.startsWith(import.meta.env.BASE_URL)).toBe(true)
    expect(BUNDLED_GPL.endsWith('/stockfish/COPYING.txt')).toBe(true)
  })

  it('links the license texts of chess.js, React and the fonts, which the build ships with the app', () => {
    renderAbout()
    const credits = screen.getByRole('heading', { level: 2, name: 'Créditos e licenças' }).closest('section')!
    const link = within(credits).getByRole('link', { name: /Textos das licenças/ })
    expect(link.getAttribute('href')).toBe(THIRD_PARTY_LICENSES)
    expect(link.closest('p')?.previousElementSibling?.textContent).toContain(
      'as licenças completas do chess.js, do React e das fontes vêm junto com o app.',
    )
    // The build writes that very file, under a name that reads as third-party notices, never as
    // the license of Xadrezverso's own code (LICENSE, COPYING).
    expect(viteConfig).toContain("license: { fileName: 'licencas-de-terceiros.txt' }")
    expect(THIRD_PARTY_LICENSES.split('/').at(-1)).not.toMatch(/^(LICEN[CS]E|COPYING)/i)
  })

  it('credits each project with its license and link', () => {
    renderAbout()
    const expected: [string, string, string][] = [
      ['Stockfish', 'GPLv3', 'https://stockfishchess.org'],
      ['stockfish.js', 'GPLv3', 'https://github.com/nmrugg/stockfish.js'],
      ['chess.js', 'BSD-2-Clause', 'https://github.com/jhlywa/chess.js'],
      ['React', 'MIT', 'https://github.com/facebook/react'],
      ['Fontes Archivo e Geist Mono', 'SIL Open Font License 1.1', 'https://github.com/Omnibus-Type/Archivo'],
    ]
    for (const [name, license, href] of expected) {
      const item = credit(name)
      expect(item.querySelector('.about-credit-license')?.textContent, name).toBe(`Licença: ${license}`)
      expect(hrefs(item), name).toContain(href)
    }
    expect(hrefs(credit('Stockfish'))).toContain('https://github.com/official-stockfish/Stockfish')
    expect(hrefs(credit('Fontes Archivo e Geist Mono'))).toEqual([
      'https://github.com/Omnibus-Type/Archivo',
      'https://github.com/vercel/geist-font',
      'https://openfontlicense.org',
    ])
  })

  it('opens every link in another tab, and says so', () => {
    renderAbout()
    for (const link of screen.getAllByRole('link')) {
      expect(link.getAttribute('target')).toBe('_blank')
      expect(link.getAttribute('rel')).toContain('noreferrer')
      expect(link.textContent).toContain('(abre em outra aba)')
    }
  })

  it('states no license for the code of Xadrezverso itself', () => {
    renderAbout()
    const page = document.querySelector('.about-page')!.cloneNode(true) as HTMLElement
    // License names may appear only in the credits and in the Stockfish notice.
    for (const part of page.querySelectorAll('.about-credits, .about-notice')) part.remove()
    expect(page.textContent).not.toMatch(/\b(A?GPL|LGPL|GPLv\d|MIT|BSD|Apache|MPL|ISC)\b|Creative Commons|domínio público|licenciad/i)
  })

  it('goes back with "Voltar" (top) and "Voltar ao início" (bottom)', () => {
    const onBack = renderAbout()
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Voltar ao início' }))
    expect(onBack).toHaveBeenCalledTimes(2)
  })
})
