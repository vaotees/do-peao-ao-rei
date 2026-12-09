/**
 * "Sobre": what the game is (a chess game for people who want to learn), "o motor calcula, o
 * mentor explica", what stays private (each player's own help, which between friends only the
 * curtain keeps from the other; nothing leaves the device) and the credits and licenses of what
 * it uses (with the license texts that ship with the app), and the GPLv3 notice of Stockfish.
 * The credits and the notice name the Stockfish build that ships with the app
 * (STOCKFISH_JS_VERSION, from Stockfish STOCKFISH_VERSION), and their source links open the code
 * of those very releases; the notice also links the license and the VERSION.txt that ship next to
 * the engine.
 *
 * It states no license for the app's own code: that is the owner's decision.
 */
import { useId, type ReactNode } from 'react'
import { Icon } from '../components/Icon'
import { NO_CURTAIN_NOTE } from '../mentor/mentorText'
import './AboutScreen.css'

export interface AboutScreenProps {
  /** "Voltar". */
  onBack: () => void
}

/*
 * The Stockfish that ships with the app: the "lite" single-threaded engine of the npm package
 * `stockfish` (stockfish.js), which scripts/copy-stockfish.mjs copies to public/stockfish/. A test
 * compares both versions with node_modules/stockfish/package.json, so they cannot go stale: when
 * the package changes, update them here and in the README's licenses table, and check on GitHub
 * that the source links below still point at real tags (today v19.0.1 and sf_19).
 */
/** The stockfish.js release: the package's `version`. */
export const STOCKFISH_JS_VERSION = '19.0.1'
/** The Stockfish release that stockfish.js compiles: the package's `buildVersion`. */
export const STOCKFISH_VERSION = '19'

const ABOUT_LINKS = {
  // This game's own code (public; its license is not chosen yet, so the page names none).
  code: 'https://github.com/vaotees/do-peao-ao-rei',
  stockfish: 'https://stockfishchess.org',
  // The source code of the very releases that ship with the app, at their tags on GitHub.
  stockfishSource: `https://github.com/official-stockfish/Stockfish/tree/sf_${STOCKFISH_VERSION}`,
  stockfishJsSource: `https://github.com/nmrugg/stockfish.js/tree/v${STOCKFISH_JS_VERSION}`,
  gpl3: 'https://www.gnu.org/licenses/gpl-3.0.html',
  chessJs: 'https://github.com/jhlywa/chess.js',
  react: 'https://github.com/facebook/react',
  archivo: 'https://github.com/Omnibus-Type/Archivo',
  geist: 'https://github.com/vercel/geist-font',
  ofl: 'https://openfontlicense.org',
} as const

/** The GPLv3 text that ships with the app, next to the Stockfish files (scripts/copy-stockfish.mjs). */
const BUNDLED_GPL_URL = `${import.meta.env.BASE_URL}stockfish/COPYING.txt`

/**
 * The exact Stockfish build that ships with the app (the stockfish.js version and the engine's
 * file name), written next to the engine by scripts/copy-stockfish.mjs from the installed package.
 */
const BUNDLED_VERSION_URL = `${import.meta.env.BASE_URL}stockfish/VERSION.txt`

/**
 * The copyright notices and full license texts of what the build bundles (chess.js, React and
 * the fonts), written by the build next to index.html (build.license in vite.config.ts; it does
 * not exist under `npm run dev`). Third-party notices only.
 */
const THIRD_PARTY_LICENSES_URL = `${import.meta.env.BASE_URL}licencas-de-terceiros.txt`

export function AboutScreen({ onBack }: AboutScreenProps) {
  const titleId = useId()
  const noticeId = useId()
  return (
    <div className="about-screen">
      <article className="about-page" aria-labelledby={titleId}>
        <header className="about-header">
          <button type="button" className="btn btn-ghost about-back" onClick={onBack}>
            <Icon name="chevron-down" className="about-back-icon" />
            Voltar
          </button>
          <p className="eyebrow">Sobre</p>
          {/* Takes the focus when the app opens this screen (tabIndex -1: not in the Tab order). */}
          <h1 id={titleId} className="about-title" tabIndex={-1}>
            Sobre este jogo
          </h1>
        </header>

        <section className="about-section">
          <h2 className="about-heading">O que é</h2>
          <p>
            Do Peão ao Rei é um jogo de xadrez para a web, feito para quem não sabe jogar, mas quer aprender. Você joga
            contra o computador ou contra um amigo no mesmo aparelho. Se quiser ajuda, liga o mentor, que ensina
            enquanto você joga: a cada lance, ele mostra o caminho em português simples, antes do erro e não só depois.
          </p>
          <p>
            O código deste jogo está no <ExternalLink href={ABOUT_LINKS.code}>GitHub</ExternalLink>.
          </p>
        </section>

        <section className="about-section">
          <h2 className="about-heading">O motor calcula, o mentor explica</h2>
          <p>
            Quem calcula os lances é o Stockfish, um dos motores de xadrez mais fortes do mundo, e as regras vêm do
            chess.js. O mentor transforma esses cálculos em frases curtas. Cada dica vem de um fato calculado: nada é
            inventado.
          </p>
        </section>

        <section className="about-section about-privacy">
          <h2 className="about-heading">Cada um com a sua ajuda</h2>
          <ul className="about-promises">
            {/* Between friends the help is private only with the curtain: the same words as the
                game's own screens (NO_CURTAIN_NOTE). */}
            <li>
              Cada jogador escolhe a própria ajuda. Entre amigos, com a cortina entre os turnos, cada um vê só a sua.{' '}
              {NO_CURTAIN_NOTE}
            </li>
            <li>
              Tudo é calculado no seu aparelho: suas partidas e suas ajudas não são enviadas para lugar nenhum.
            </li>
            <li>Não tem login nem conta. Suas escolhas ficam guardadas só neste navegador.</li>
          </ul>
        </section>

        <section className="about-section">
          <h2 className="about-heading">Créditos e licenças</h2>
          <p className="about-lead">Este jogo existe graças a estes projetos abertos:</p>
          <ul className="about-credits">
            <Credit
              name="Stockfish"
              license="GPLv3"
              links={[
                { href: ABOUT_LINKS.stockfish, label: 'Site oficial' },
                { href: ABOUT_LINKS.stockfishSource, label: `Código-fonte do Stockfish ${STOCKFISH_VERSION}` },
              ]}
            >
              O motor de xadrez que calcula os lances do computador e as análises do mentor. Feito pelos desenvolvedores
              do Stockfish. Este jogo usa o Stockfish {STOCKFISH_VERSION}.
            </Credit>
            <Credit
              name="stockfish.js"
              license="GPLv3"
              links={[{ href: ABOUT_LINKS.stockfishJsSource, label: `Código-fonte do stockfish.js ${STOCKFISH_JS_VERSION}` }]}
            >
              A versão do Stockfish que roda dentro do navegador, de Nathan Rugg e colaboradores. Este jogo usa a
              versão “lite” do stockfish.js {STOCKFISH_JS_VERSION}, sem modificações.
            </Credit>
            <Credit name="chess.js" license="BSD-2-Clause" links={[{ href: ABOUT_LINKS.chessJs, label: 'chess.js' }]}>
              As regras do xadrez: lances permitidos, xeque, xeque-mate, roque, en passant, promoção e empates. De Jeff
              Hlywa.
            </Credit>
            <Credit name="React" license="MIT" links={[{ href: ABOUT_LINKS.react, label: 'React' }]}>
              A biblioteca que monta a interface.
            </Credit>
            <Credit
              name="Fontes Archivo e Geist Mono"
              license="SIL Open Font License 1.1"
              links={[
                { href: ABOUT_LINKS.archivo, label: 'Archivo' },
                { href: ABOUT_LINKS.geist, label: 'Geist Mono' },
                { href: ABOUT_LINKS.ofl, label: 'Texto da licença OFL' },
              ]}
            >
              As letras do jogo: Archivo, do Omnibus-Type, e Geist Mono, da Vercel. Vêm junto com o app, sem serviço
              externo.
            </Credit>
          </ul>
          <p className="about-lead">
            Os avisos de direitos autorais e as licenças completas do chess.js, do React e das fontes vêm junto com o
            app.
          </p>
          <p className="about-credit-links">
            <ExternalLink href={THIRD_PARTY_LICENSES_URL}>Textos das licenças</ExternalLink>
          </p>

          <aside className="about-notice" aria-labelledby={noticeId}>
            <h3 id={noticeId} className="about-notice-title">
              Aviso de licença do Stockfish (GPLv3)
            </h3>
            <p>
              O Stockfish e o stockfish.js são software livre: você pode redistribuí-los e modificá-los nos termos da
              Licença Pública Geral GNU, versão 3 (GNU GPLv3), publicada pela Free Software Foundation.
            </p>
            <p>Eles são distribuídos na esperança de serem úteis, mas sem nenhuma garantia.</p>
            <p>
              O stockfish.js {STOCKFISH_JS_VERSION}, baseado no Stockfish {STOCKFISH_VERSION}, vem junto com o app, sem
              modificações. O código-fonte completo dessas versões está nos links abaixo.
            </p>
            <ul className="about-notice-links">
              <li>
                <ExternalLink href={ABOUT_LINKS.gpl3}>Texto da licença GPLv3 (em inglês)</ExternalLink>
              </li>
              <li>
                <ExternalLink href={BUNDLED_GPL_URL}>Cópia da licença que acompanha o app</ExternalLink>
              </li>
              <li>
                <ExternalLink href={BUNDLED_VERSION_URL}>Versão exata que acompanha o app</ExternalLink>
              </li>
              <li>
                <ExternalLink href={ABOUT_LINKS.stockfishSource}>Código-fonte do Stockfish {STOCKFISH_VERSION}</ExternalLink>
              </li>
              <li>
                <ExternalLink href={ABOUT_LINKS.stockfishJsSource}>
                  Código-fonte do stockfish.js {STOCKFISH_JS_VERSION}
                </ExternalLink>
              </li>
            </ul>
          </aside>
        </section>

        <footer className="about-footer">
          <button type="button" className="btn about-back-bottom" onClick={onBack}>
            <Icon name="chevron-down" className="about-back-icon" />
            Voltar ao início
          </button>
        </footer>
      </article>
    </div>
  )
}

interface CreditProps {
  name: string
  license: string
  links: readonly { href: string; label: string }[]
  children: ReactNode
}

function Credit({ name, license, links, children }: CreditProps) {
  return (
    <li className="about-credit">
      <div className="about-credit-head">
        <h3 className="about-credit-name">{name}</h3>
        <span className="about-credit-license">
          <span className="visually-hidden">Licença: </span>
          {license}
        </span>
      </div>
      <p className="about-credit-text">{children}</p>
      <p className="about-credit-links">
        {links.map((link) => (
          <ExternalLink key={link.href} href={link.href}>
            {link.label}
          </ExternalLink>
        ))}
      </p>
    </li>
  )
}

/** A link that opens in another tab (said to screen readers, shown with a small arrow). */
function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="about-link" href={href} target="_blank" rel="noreferrer">
      {children}
      <svg className="about-link-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M7 17 17 7M9 7h8v8" />
      </svg>
      <span className="visually-hidden"> (abre em outra aba)</span>
    </a>
  )
}
