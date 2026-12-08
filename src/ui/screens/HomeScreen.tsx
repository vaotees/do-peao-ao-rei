/**
 * Home screen, the first impression: a full-screen hero with the board in 3D perspective
 * turning slowly, the promise ("Jogue xadrez do seu jeito."), the two ways in ("Começar a jogar"
 * and "Como as peças andam"), the optional help (Semáforo · Radar · Mentor, under "Ajuda
 * opcional") and a discreet "Sobre".
 *
 * With a game in progress (kept alive while this screen shows), "Continuar partida" leads back
 * to it and "Nova partida" (to the setup) takes the place of "Começar a jogar".
 *
 * Phones: the board on top and everything else under it; at 375 x 812 the board, the title, the
 * subtitle and the buttons fit without scrolling. Desktop (and phones held sideways): the text
 * on the left and the board, the hero, on the right.
 *
 * The chips' explanation opens under the chips, over the page, so "Sobre" is never under the
 * chips: beside them, or above them when the row is too narrow for both. Nothing moves when the
 * explanation opens or closes, so a tap or click on "Sobre" always lands.
 */
import { useId } from 'react'
import { FeatureChips } from '../hero/FeatureChips'
import { HeroBoard } from '../hero/HeroBoard'
import './HomeScreen.css'

export interface HomeScreenProps {
  /** "Começar a jogar" ("Nova partida" with a game in progress): goes to the game setup. */
  onStart: () => void
  /** A game is in progress: "Continuar partida", the main action, goes back to it. */
  onContinue?: () => void
  /** "Como as peças andam". */
  onOpenGuide: () => void
  /** "Sobre". */
  onOpenAbout: () => void
}

export const HOME_TITLE = 'Jogue xadrez do seu jeito.'
export const HOME_SUBTITLE =
  'Contra o computador ou contra um amigo. Se quiser ajuda, ligue o mentor: ele avisa dos perigos e explica cada lance.'

export function HomeScreen({ onStart, onContinue, onOpenGuide, onOpenAbout }: HomeScreenProps) {
  const titleId = useId()
  return (
    <div className="home-screen">
      <section className={`home-hero${onContinue ? ' home-hero--resume' : ''}`} aria-labelledby={titleId}>
        <div className="home-visual">
          <HeroBoard className="home-board" />
        </div>
        <div className="home-copy">
          {/* Takes the focus when the app opens this screen (tabIndex -1: not in the Tab order). */}
          <h1 id={titleId} className="home-title" tabIndex={-1}>
            {HOME_TITLE.slice(0, -1)}
            <span className="home-title-dot">.</span>
          </h1>
          <p className="home-subtitle">{HOME_SUBTITLE}</p>
          <div className="home-actions">
            {onContinue ? (
              <>
                <button type="button" className="btn btn-primary home-action home-action--main" onClick={onContinue}>
                  Continuar partida
                </button>
                <button type="button" className="btn home-action" onClick={onStart}>
                  Nova partida
                </button>
              </>
            ) : (
              <button type="button" className="btn btn-primary home-action home-action--main" onClick={onStart}>
                Começar a jogar
              </button>
            )}
            <button type="button" className="btn home-action" onClick={onOpenGuide}>
              Como as peças andam
            </button>
          </div>
          {/* The chips' explanation opens under this row: "Sobre" sits beside the chips, or above
              them on narrow phones, never under the explanation (HomeScreen.css). */}
          <div className="home-more">
            <FeatureChips className="home-chips" />
            <button type="button" className="home-about" onClick={onOpenAbout}>
              Sobre
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}
