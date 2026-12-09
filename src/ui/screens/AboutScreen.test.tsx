import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import stockfishPackage from 'stockfish/package.json'
import { afterEach, describe, expect, it, vi } from 'vitest'
import readme from '../../../README.md?raw'
import copyStockfishScript from '../../../scripts/copy-stockfish.mjs?raw'
import viteConfig from '../../../vite.config.ts?raw'
import { NO_CURTAIN_NOTE } from '../mentor/mentorText'
import { AboutScreen, STOCKFISH_JS_VERSION, STOCKFISH_VERSION } from './AboutScreen'

/** The GPLv3 text copied next to the Stockfish files by scripts/copy-stockfish.mjs. */
const BUNDLED_GPL = `${import.meta.env.BASE_URL}stockfish/COPYING.txt`

/** The exact Stockfish build, written next to the Stockfish files by scripts/copy-stockfish.mjs. */
const BUNDLED_VERSION = `${import.meta.env.BASE_URL}stockfish/VERSION.txt`

/** The source code of the releases that ship with the app, at their tags (checked on GitHub). */
const STOCKFISH_SOURCE = 'https://github.com/official-stockfish/Stockfish/tree/sf_19'
const STOCKFISH_JS_SOURCE = 'https://github.com/nmrugg/stockfish.js/tree/v19.0.1'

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
  it('says what the game is, who it is for, its principle and what stays private', () => {
    renderAbout()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Sobre este jogo')
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
      'O que é',
      'O motor calcula, o mentor explica',
      'Cada um com a sua ajuda',
      'Créditos e licenças',
    ])
    // Made for people who do not know how to play yet; the help is optional, never always on.
    expect(
      screen.getByText(
        'Do Peão ao Rei é um jogo de xadrez para a web, feito para quem não sabe jogar, mas quer aprender. ' +
          'Você joga contra o computador ou contra um amigo no mesmo aparelho. Se quiser ajuda, liga o mentor, que ' +
          'ensina enquanto você joga: a cada lance, ele mostra o caminho em português simples, antes do erro e não só ' +
          'depois.',
      ),
    ).toBeTruthy()
    // No company and no author: the section's only link is the game's own code.
    expect(document.body.textContent).not.toMatch(/Urbiverso|Xadrezverso|projeto da/i)
    const section = screen.getByRole('heading', { level: 2, name: 'O que é' }).closest('section')!
    expect(within(section).getByText(/O código deste jogo está no/).textContent).toBe(
      'O código deste jogo está no GitHub (abre em outra aba).',
    )
    expect(hrefs(section)).toEqual(['https://github.com/vaotees/do-peao-ao-rei'])
    // Between friends the help is hidden from the other only with the curtain, in the game's own
    // words: no promise that holds only with it.
    expect(
      screen.getByText(
        'Cada jogador escolhe a própria ajuda. Entre amigos, com a cortina entre os turnos, cada um vê só a sua. ' +
          NO_CURTAIN_NOTE,
      ),
    ).toBeTruthy()
    expect(NO_CURTAIN_NOTE).toBe('Sem a cortina, os dois veem a ajuda de quem está na vez.')
    expect(document.body.textContent).not.toMatch(/só sua|nunca fica sabendo/)
    // The README says the same.
    const readmeText = readme.replace(/\s+/g, ' ')
    expect(readmeText).toContain(`Entre amigos, com a cortina entre os turnos, cada um vê só a sua. ${NO_CURTAIN_NOTE}`)
    expect(readmeText).not.toContain('nunca fica sabendo')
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
      BUNDLED_VERSION,
      STOCKFISH_SOURCE,
      STOCKFISH_JS_SOURCE,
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

  it('names the Stockfish build that ships with the app: the one installed, never a stale version', () => {
    // scripts/copy-stockfish.mjs copies the engine of this very package. After an update this fails
    // until the versions, the tags in the source links and the README's licenses table follow.
    expect(STOCKFISH_JS_VERSION).toBe(stockfishPackage.version)
    expect(STOCKFISH_VERSION).toBe(stockfishPackage.buildVersion)
    expect([STOCKFISH_JS_VERSION, STOCKFISH_VERSION]).toEqual(['19.0.1', '19'])

    renderAbout()
    expect(credit('Stockfish').textContent).toContain('Este jogo usa o Stockfish 19.')
    expect(credit('stockfish.js').textContent).toContain(
      'Este jogo usa a versão “lite” do stockfish.js 19.0.1, sem modificações.',
    )
    expect(notice().textContent).toContain(
      'O stockfish.js 19.0.1, baseado no Stockfish 19, vem junto com o app, sem modificações. O código-fonte completo dessas versões está nos links abaixo.',
    )
    // The source links, in the credits and in the notice, open the code of those very releases.
    const link = (container: HTMLElement, name: RegExp) => within(container).getByRole('link', { name })
    for (const container of [credit('Stockfish'), notice()]) {
      expect(link(container, /^Código-fonte do Stockfish 19(?![\d.])/).getAttribute('href')).toBe(STOCKFISH_SOURCE)
    }
    for (const container of [credit('stockfish.js'), notice()]) {
      expect(link(container, /^Código-fonte do stockfish\.js 19\.0\.1(?![\d.])/).getAttribute('href')).toBe(
        STOCKFISH_JS_SOURCE,
      )
    }
    // The file the copy script writes next to the engine names the exact build, under the app base.
    expect(link(notice(), /^Versão exata que acompanha o app/).getAttribute('href')).toBe(BUNDLED_VERSION)
    expect(BUNDLED_VERSION.startsWith(import.meta.env.BASE_URL)).toBe(true)
    expect(copyStockfishScript).toContain("writeFileSync(join(outDir, 'VERSION.txt')")
    // The README's licenses table names the same versions and links.
    expect(readme).toContain(`[Stockfish](https://stockfishchess.org) ${STOCKFISH_VERSION} (motor de xadrez)`)
    expect(readme).toContain(`[stockfish.js](https://github.com/nmrugg/stockfish.js) ${STOCKFISH_JS_VERSION} (pacote npm`)
    expect(readme).toContain(`<${STOCKFISH_SOURCE}>`)
    expect(readme).toContain(`<${STOCKFISH_JS_SOURCE}>`)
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
    // the license of the app's own code (LICENSE, COPYING).
    expect(viteConfig).toContain("license: { fileName: 'licencas-de-terceiros.txt' }")
    expect(THIRD_PARTY_LICENSES.split('/').at(-1)).not.toMatch(/^(LICEN[CS]E|COPYING)/i)
  })

  it('credits each project with its license and link', () => {
    renderAbout()
    const expected: [string, string, string][] = [
      ['Stockfish', 'GPLv3', 'https://stockfishchess.org'],
      ['stockfish.js', 'GPLv3', STOCKFISH_JS_SOURCE],
      ['chess.js', 'BSD-2-Clause', 'https://github.com/jhlywa/chess.js'],
      ['React', 'MIT', 'https://github.com/facebook/react'],
      ['Fontes Archivo e Geist Mono', 'SIL Open Font License 1.1', 'https://github.com/Omnibus-Type/Archivo'],
    ]
    for (const [name, license, href] of expected) {
      const item = credit(name)
      expect(item.querySelector('.about-credit-license')?.textContent, name).toBe(`Licença: ${license}`)
      expect(hrefs(item), name).toContain(href)
    }
    expect(hrefs(credit('Stockfish'))).toEqual(['https://stockfishchess.org', STOCKFISH_SOURCE])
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

  it('states no license for the code of the app itself', () => {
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
