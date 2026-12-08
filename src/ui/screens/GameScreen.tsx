/**
 * Game screen, "Tabuleiro Vivo" layout: the board is the hero and the interface breathes around
 * it. Every rule comes from chess.js (useChessGame).
 *
 * Who plays (`config`, kept in the URL by the app):
 * - two friends on the same device (stage 1): both colors move here, "Desfazer" takes back one
 *   half-move, texts name the colors ("Vez das Brancas");
 * - against the computer (stage 2): the human's color is at the bottom and only it can move,
 *   only on the human's turn; the computer (useComputerOpponent, Stockfish in a Web Worker)
 *   answers with its personality. Its chip shows the personality ("Calmo", with "Computador" as a
 *   quiet second line), "pensando" while it thinks and "Preparando o computador 45%" while its
 *   engine loads (the human may already move). When loading takes long on the computer's turn, a
 *   calm notice over the board offers to play with a friend meanwhile; when it fails, a dialog
 *   offers to try again. "Desfazer" goes back to the human's turn (see game/undo.ts). Texts and
 *   results speak to the human ("Sua vez", "Você venceu!").
 *
 * A tap that cannot pick a piece (the other side's piece, or the computer is thinking) shows a
 * short hint over the board for a moment, and "Sortear" shows the drawn color the same way;
 * screen readers hear the full sentence instead (the hint is aria-hidden).
 *
 * Keyboard focus never falls off the page: "Desfazer" with nothing to take back stays focusable
 * (aria-disabled), "Jogar de novo" and "Jogar com um amigo" move it to the board, and the error
 * dialog returns it to the board (desktop) or the Menu button (phones).
 *
 * "Nova partida" opens NewGameDialog (opponent, personality and color, the current game
 * preselected); "Jogar de novo" restarts the same configuration at once ("Sortear" draws again).
 *
 * Phones (< 960 px): board almost edge to edge, compact chips above and below, a status line and
 * a glass action bar within thumb reach (Desfazer, Dica, Mentor, Menu; "Virar" lives in the
 * Menu). Held sideways, the chips move beside the board (the mentor's bubble joins them) and the
 * action bar becomes a rail on the right. Tablets in portrait get larger chips. Desktop: the board and a side column (mentor card,
 * move list, status and controls as glass cards) centered together, opponent chip above the board
 * and own chip below.
 *
 * The private mentor (stage 3, useMentor): help for ONE player at a time, the viewer (see
 * useGameMentor.ts): the human against the computer; between friends, the side to move once the
 * hot-seat rules allow it (useHotSeat.ts: a private setup at the start of every game, and the
 * curtain between turns). Its parts: halos, rings and the hint arrow on the board, the advantage
 * thermometer beside it (its slot keeps its room whatever anyone chose, so the board never
 * changes size), the mentor card on desktop, the peek bubble, "Dica" and "Mentor" and the mentor
 * sheet on phones, the warning before a risky move (useMoveSelection's `beforeMove`), and "Seu
 * mentor" (the viewer's own settings). Nothing of it renders without a viewer or with every help
 * off, and the shared parts (move list, chips, status line, announcements, end-of-game dialog)
 * never carry any of it. "Ver meu resumo" (SummaryFlow) shows each player's private summary.
 */
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type RefObject,
} from 'react'
import { usePreferences } from '../../app/preferences'
import { withViewTransition } from '../../app/viewTransition'
import { PERSONALITIES } from '../../engine/personalities'
import {
  FRIEND_GAME,
  parseGameConfig,
  resolveHumanColor,
  sameGameConfig,
  serializeGameConfig,
  type GameConfig,
} from '../../game/config'
import { COLOR_NAME_PT } from '../../game/pieceInfo'
import { otherColor, type Color, type GameSnapshot, type MoveInput, type Square } from '../../game/types'
import { undoPlies } from '../../game/undo'
import { useChessGame, type ChessGameApi } from '../../game/useChessGame'
import { setSeatSettings } from '../../mentor/settingsStore'
import { useMentor } from '../../mentor/useMentor'
import { BoardView } from '../board/BoardView'
import { BottomSheet } from '../components/BottomSheet'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icon'
import { IconButton } from '../components/IconButton'
import { LiveRegion } from '../components/LiveRegion'
import { useAnnouncer } from '../components/useAnnouncer'
import { useMediaQuery } from '../components/useMediaQuery'
import { readDurationToken } from '../components/usePresence'
import { useSizeVariables } from '../components/useSizeVariables'
import { GameOverDialog } from '../game/GameOverDialog'
import {
  describeMove,
  describeNewGame,
  describeResult,
  describeSelection,
  describeStatus,
  describeTurn,
  describeUndo,
  drawnColorHint,
  turnHint,
  type Perspective,
  type ResultText,
} from '../game/gameText'
import { MoveHistory } from '../game/MoveHistory'
import { PlayerChip, type PlayerOutcome } from '../game/PlayerChip'
import { PromotionPicker } from '../game/PromotionPicker'
import { SummaryFlow } from '../game/SummaryFlow'
import { useComputerOpponent, type ComputerOpponent } from '../game/useComputerOpponent'
import { useMoveSelection, type MoveSelection } from '../game/useMoveSelection'
import {
  Curtain,
  MentorButton,
  MentorCard,
  MentorHintButton,
  MentorIcon,
  MentorPeek,
  MentorSettingsSheet,
  MentorSheet,
  Thermometer,
  WarningDialog,
  type PrivateMentorSetupResult,
} from '../mentor'
import { NewGameDialog } from '../setup/NewGameDialog'
import { PrivateSetupLayer } from './PrivateSetupLayer'
import { firstFocusable, useMentorPanels, useMentorSeats } from './useGameMentor'
import { useHotSeat } from './useHotSeat'
import './GameScreen.css'

export interface GameScreenProps {
  /**
   * Who plays (default: two friends on this device). A different value (the URL changed) starts
   * a new game with it.
   */
  config?: GameConfig
  /**
   * The player started a game with another configuration from this screen ("Nova partida",
   * "Jogar com um amigo"): keep it, e.g. in the URL, so a reload plays the same way.
   */
  onConfigChange?: (config: GameConfig) => void
  /** Starting position in FEN (default: the initial position). "Nova partida" returns to it. */
  initialFen?: string
  /** Moves (SAN or UCI) replayed once when the screen mounts: resuming a game, demos, tests. */
  initialMoves?: readonly string[]
}

/** The game being played: its configuration, with "Sortear" already drawn. */
interface Session {
  /** Increases with every new game (the computer's engine hears "ucinewgame"). */
  id: number
  config: GameConfig
  /** The human's color against the computer; null between two friends (both play here). */
  humanColor: Color | null
}

/** Same breakpoint as GameScreen.css. */
export const WIDE_LAYOUT_QUERY = '(min-width: 960px)'
/** Tablets in portrait (and other roomy screens below 960 px): larger chips. Same as the CSS. */
export const ROOMY_LAYOUT_QUERY = '(min-width: 600px) and (min-height: 600px)'
/** Phones held sideways (below 960 px): chips, status and the mentor's bubble beside the board. Same as the CSS. */
export const SIDEWAYS_LAYOUT_QUERY = '(min-aspect-ratio: 6/5)'
/**
 * Lets the final move land on the board before the end-of-game dialog covers it. Built from the
 * duration tokens (about 0.8 s), so prefers-reduced-motion, which shrinks them, removes the wait.
 */
function gameOverDelayMs(): number {
  return readDurationToken('--dur-slow', 520) + readDurationToken('--dur-medium', 280)
}

/** How long a hint stays over the board ("Essa peça é do computador."). */
export const HINT_MS = 2600
/** "Sorteio: você joga com as Pretas." stays a little longer. */
export const DRAWN_HINT_MS = 3200
/** "Tentar de novo" reads "Tentando…" at least this long, so the tap visibly does something. */
export const RETRY_FEEDBACK_MS = 800
const ERROR_TEXT = 'Pode ser a conexão com a internet. Tente de novo ou jogue com um amigo neste aparelho.'
const RETRY_FAILED_TEXT = 'Ainda não deu certo. Confira a internet e tente de novo.'
const SLOW_TITLE = 'Está demorando um pouco.'
const SLOW_TEXT = 'Você pode esperar ou jogar com um amigo.'

/** "Sortear": the human's color is drawn at every new game. */
function drawsColor(config: GameConfig): boolean {
  return config.opponent === 'computer' && config.humanColor === 'random'
}

/** The board's keyboard entry point: its one tabbable square. */
function boardEntry(root: HTMLElement | null): HTMLElement | null {
  return root?.querySelector<HTMLElement>('.game-board-view [role="gridcell"][tabindex="0"]') ?? null
}

function perspectiveOf(session: Session): Perspective | null {
  if (session.config.opponent !== 'computer' || session.humanColor === null) return null
  return { human: session.humanColor, opponentName: PERSONALITIES[session.config.personality].name }
}

export function GameScreen({ config = FRIEND_GAME, onConfigChange, initialFen, initialMoves }: GameScreenProps) {
  const api = useChessGame(initialFen)
  const { snapshot } = api
  const { history, result, turn } = snapshot
  useReplayMoves(api, initialMoves)

  const [session, setSession] = useState<Session>(() => ({ id: 0, config, humanColor: resolveHumanColor(config) }))
  const [orientation, setOrientation] = useState<Color>(() => session.humanColor ?? 'w')
  const computerGame = session.config.opponent === 'computer' ? session.config : null
  const humanColor = session.humanColor
  const computerColor = humanColor ? otherColor(humanColor) : null
  const perspective = useMemo(() => perspectiveOf(session), [session])

  const wide = useMediaQuery(WIDE_LAYOUT_QUERY)
  const roomy = useMediaQuery(ROOMY_LAYOUT_QUERY)
  const sideways = useMediaQuery(SIDEWAYS_LAYOUT_QUERY) && !wide
  const { preferences, toggleTheme } = usePreferences()
  const { announcement, announce } = useAnnouncer()
  const opponent = useComputerOpponent(api, {
    personality: computerGame?.personality ?? null,
    color: computerColor,
    gameId: session.id,
  })
  const playerColors = useMemo(() => (humanColor ? [humanColor] : undefined), [humanColor])

  // The private mentor: who is looking now (useGameMentor.ts, useHotSeat.ts).
  const friendGame = session.config.opponent === 'friend'
  const hotSeat = useHotSeat({ active: friendGame, gameId: session.id, turn, over: result !== null })
  const mentorSeats = useMentorSeats(session.config.opponent, humanColor, hotSeat.viewerColor)
  const { viewer } = mentorSeats
  // The warning goes through a ref: the mentor needs the selection, and the selection asks it.
  // Only a viewer who wants warnings gets it, so moves stay synchronous otherwise.
  const mentorBeforeMove = useRef<(move: MoveInput) => Promise<boolean>>(() => Promise.resolve(true))
  const selection = useMoveSelection(api, {
    playerColors,
    disabled: opponent.thinking || hotSeat.locked,
    beforeMove: mentorSeats.warningsOn ? (move) => mentorBeforeMove.current(move) : undefined,
  })
  const mentor = useMentor({
    snapshot,
    viewer,
    opponent: session.config.opponent,
    opponentName: perspective?.opponentName,
    selectedSquare: selection.selectedSquare,
    gameId: session.id,
    seats: mentorSeats.seats,
  })
  useLayoutEffect(() => {
    mentorBeforeMove.current = mentor.actions.beforeMove
  })
  const { view, actions: mentorActions } = mentor
  // No viewer, or every help off: nothing of the mentor renders at all.
  const mentorOn = viewer !== null && view.enabled
  const panels = useMentorPanels(viewer?.id ?? null)
  const [summaryOpen, setSummaryOpen] = useState(false)

  const gameOver = useGameOverDialog(snapshot)
  useMoveAnnouncements(snapshot, announce, perspective)
  useSelectionAnnouncements(selection, snapshot, announce)

  const { hint, showHint, clearHint } = useBoardHint()
  const [menuOpen, setMenuOpen] = useState(false)
  const [newGameOpen, setNewGameOpen] = useState(false)
  // "Tentar de novo": 'busy' shows "Tentando…"; 'waiting' means the dialog closed while the
  // engine still loads, so a failure then is a failure after a retry too.
  const [retryPhase, setRetryPhase] = useState<'idle' | 'busy' | 'waiting'>('idle')
  const [failedAgain, setFailedAgain] = useState(false)
  if (retryPhase === 'waiting' && opponent.status !== 'loading') {
    setRetryPhase('idle')
    setFailedAgain(opponent.status === 'error')
  }
  // The menu and mentor sheets only exist on narrow layouts: going wide closes them for good
  // (they must not pop open again by themselves when the screen gets narrow later).
  if (wide && menuOpen) setMenuOpen(false)
  if (wide && panels.sheetOpen) panels.closeSheet()
  const layoutRef = useRef<HTMLDivElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const firstMenuItemRef = useRef<HTMLButtonElement>(null)
  const retryButtonRef = useRef<HTMLButtonElement>(null)
  const mentorButtonRef = useRef<HTMLButtonElement>(null)
  const mentorControlRef = useRef<HTMLButtonElement>(null)
  const summaryTriggerRef = useRef<Element | null>(null)
  useSizeVariables(layoutRef, '--game-w', '--game-h')

  // Focus targets, read when something closes (what opened it may be gone by then).
  const { settingsOpener } = panels
  const focusTargets = useMemo<Record<'board' | 'settingsReturn' | 'mentorButton' | 'summaryReturn', RefObject<HTMLElement | null>>>(
    () => ({
      board: {
        get current() {
          return boardEntry(layoutRef.current)
        },
      },
      settingsReturn: {
        get current() {
          const opener = settingsOpener.current
          return firstFocusable(opener, mentorButtonRef.current, mentorControlRef.current, menuButtonRef.current)
        },
      },
      mentorButton: {
        get current() {
          return firstFocusable(mentorButtonRef.current, menuButtonRef.current)
        },
      },
      summaryReturn: {
        get current() {
          return firstFocusable(summaryTriggerRef.current, menuButtonRef.current, boardEntry(layoutRef.current))
        },
      },
    }),
    [settingsOpener],
  )

  // Only for the look of "Desfazer": undo() counts on the live game.
  const canUndo = undoPlies(history, humanColor) > 0
  const inProgress = history.length > 0 && result === null
  const resultText = result ? describeResult(result, turn, perspective) : null
  // A turn hint belongs to the position it was shown on: the next move or undo removes it.
  const shownHint = hint && (hint.position === null || hint.position === snapshot) ? hint : null
  const retryBusy = retryPhase === 'busy'
  const errorOpen = opponent.status === 'error' || retryBusy
  // Loading takes long while the human waits for the computer: offer another way to play.
  const slowNotice = opponent.slowLoading && opponent.thinking && !errorOpen

  /** Starts a new game: the board resets, "Sortear" is drawn, the computer hears "ucinewgame". */
  function startGame(nextConfig: GameConfig) {
    // First of all: a late answer for the old game must never land in the new one.
    opponent.cancel()
    const nextHuman = resolveHumanColor(nextConfig)
    const nextSession: Session = { id: session.id + 1, config: nextConfig, humanColor: nextHuman }
    const keepOrientation = nextHuman === null && session.config.opponent === 'friend'
    setSession(nextSession)
    if (!keepOrientation) setOrientation(nextHuman ?? 'w')
    setMenuOpen(false)
    setNewGameOpen(false)
    panels.closeAll()
    setSummaryOpen(false)
    setRetryPhase('idle')
    setFailedAgain(false)
    api.reset()
    const drawn = drawsColor(nextConfig) && nextHuman !== null
    announce(describeNewGame(api.game.turn(), perspectiveOf(nextSession), drawn))
    if (drawn) showHint([drawnColorHint(nextHuman)], DRAWN_HINT_MS, null)
    else clearHint()
    if (!sameGameConfig(nextConfig, config)) onConfigChange?.(nextConfig)
  }

  // A new configuration from outside (the URL changed): start a game with it. The screen's own
  // changes come back here too, already applied.
  const configKey = serializeGameConfig(config)
  const latest = useRef({ session, startGame, status: opponent.status, wide })
  useLayoutEffect(() => {
    latest.current = { session, startGame, status: opponent.status, wide }
  })
  useEffect(() => {
    const next = parseGameConfig(configKey)
    if (!sameGameConfig(next, latest.current.session.config)) latest.current.startGame(next)
  }, [configKey])

  // A game that opens with "Sortear" (a link, a reload): say which color was drawn, as a new game
  // started here does.
  const greeted = useRef(false)
  useEffect(() => {
    if (greeted.current) return
    greeted.current = true
    const { session: first } = latest.current
    if (!drawsColor(first.config) || first.humanColor === null) return
    announce(describeNewGame(api.game.turn(), perspectiveOf(first), true))
    showHint([drawnColorHint(first.humanColor)], DRAWN_HINT_MS, null)
  }, [announce, api.game, showHint])

  // Moves the keyboard focus to the board after the next commit (the button that was pressed
  // may be gone by then). It runs after the dialogs' own focus return, so it has the last word.
  const focusBoardNext = useRef(false)
  useEffect(() => {
    if (!focusBoardNext.current) return
    focusBoardNext.current = false
    // The private setup or the curtain covers the board: they hold the focus now.
    if (hotSeat.locked) return
    boardEntry(layoutRef.current)?.focus({ preventScroll: true })
  })

  // Where the focus goes when the error dialog closes: the board on desktop, the Menu button on
  // phones (like "Nova partida"). Read at close time.
  const afterErrorFocusRef = useMemo<RefObject<HTMLElement | null>>(
    () => ({
      get current() {
        return latest.current.wide ? boardEntry(layoutRef.current) : menuButtonRef.current
      },
    }),
    [],
  )

  function undo() {
    // Count on the live game, not on the last render: the computer's reply may have just landed.
    const plies = undoPlies(api.game.history(), humanColor)
    if (plies === 0) return
    opponent.cancel()
    const undone = api.undo(plies)
    if (undone.length > 0) announce(describeUndo(undone.length, api.game.turn(), perspective))
  }

  function playAgain() {
    startGame(session.config)
    focusBoardNext.current = true
  }

  function playWithFriend() {
    startGame(FRIEND_GAME)
    focusBoardNext.current = true
  }

  /** "Tentar de novo": a fresh engine, and "Tentando…" for a moment whatever happens. */
  function retryComputer() {
    if (retryBusy) return
    setRetryPhase('busy')
    opponent.retry()
  }

  useEffect(() => {
    if (retryPhase !== 'busy') return
    const timer = window.setTimeout(() => {
      const { status } = latest.current
      if (status === 'error') {
        // Failed again at once: the dialog stays, with new words, said once.
        setRetryPhase('idle')
        setFailedAgain(true)
        announce(RETRY_FAILED_TEXT)
      } else {
        // Ready, or still loading (the chip shows the progress): the dialog closes.
        setRetryPhase(status === 'loading' ? 'waiting' : 'idle')
        if (status === 'ready') setFailedAgain(false)
      }
    }, RETRY_FEEDBACK_MS)
    return () => window.clearTimeout(timer)
  }, [retryPhase, announce])

  // The slow-loading notice is announced once when it appears.
  useEffect(() => {
    if (slowNotice) announce(`${SLOW_TITLE} ${SLOW_TEXT}`)
  }, [slowNotice, announce])

  function requestNewGame() {
    setMenuOpen(false)
    setNewGameOpen(true)
  }

  /** "Começar" in NewGameDialog. Opened from the private setup ("Voltar"), the focus has to move on. */
  function startFromDialog(next: GameConfig) {
    if (hotSeat.setupOpen) focusBoardNext.current = true
    startGame(next)
  }

  /** Both friends chose their mentor. Without the curtain the game starts at once, on the board. */
  function completeSetup(choice: PrivateMentorSetupResult) {
    hotSeat.completeSetup(choice)
    if (!choice.curtain) focusBoardNext.current = true
  }

  function flipBoard() {
    const next = otherColor(orientation)
    setOrientation(next)
    announce(`Tabuleiro virado: ${COLOR_NAME_PT[next]} embaixo.`)
  }

  function flipFromMenu() {
    setMenuOpen(false)
    flipBoard()
  }

  /** "Seu mentor": the viewer's own settings. `opener` gets the focus back if it can. */
  function openMentorSettings(opener: Element | null) {
    setMenuOpen(false)
    // A click does not focus a button in every browser: then the fallbacks take over.
    panels.openSettings(opener === document.body ? null : opener)
  }

  /** "Ver meu resumo" (end of the game). */
  function openSummary(event: MouseEvent<HTMLElement>) {
    summaryTriggerRef.current = event.currentTarget
    setMenuOpen(false)
    setSummaryOpen(true)
  }

  /**
   * A tap that cannot pick a piece does nothing on the board: say why (the other side's piece,
   * or the computer is thinking).
   */
  function activateSquare(square: Square) {
    const mover = selection.movableColor
    const piece = snapshot.pieces.find((p) => p.square === square)
    if (mover !== null && piece && piece.color !== mover && !selection.legalTargets.includes(square)) {
      remindTurn(mover)
    } else if (mover === null && opponent.thinking && computerColor) {
      remindTurn(computerColor)
    }
    selection.onSquareActivate(square)
  }

  /** Whose turn it is: the full sentence for screen readers, a short hint on the board. */
  function remindTurn(color: Color) {
    announce(describeTurn(color, perspective))
    showHint(turnHint(color, perspective, opponent.status === 'loading'), HINT_MS, snapshot)
  }

  const outcomeOf = (color: Color): PlayerOutcome | null => {
    if (!result) return null
    if (result.winner === null) return 'draw'
    return result.winner === color ? 'won' : 'lost'
  }

  const chip = (color: Color) => (
    <PlayerChip
      color={color}
      {...chipIdentity(color, session, opponent, result === null)}
      isTurn={result === null && turn === color}
      inCheck={result === null && snapshot.inCheck && turn === color}
      captured={snapshot.capturedBy[color]}
      advantage={color === 'w' ? snapshot.materialBalance : -snapshot.materialBalance}
      outcome={outcomeOf(color)}
      size={wide || roomy ? 'md' : 'sm'}
    />
  )

  // The private setup covers the game: hidden and inert behind it (still measured, so the board
  // keeps its size). Every mentor part below is keyed by the viewer's seat: nothing carries over.
  const covered = hotSeat.setupOpen

  return (
    <div
      className={`game-screen ${wide ? 'game-screen--wide' : 'game-screen--compact'}${covered ? ' game-screen--covered' : ''}`}
    >
      <h1 className="visually-hidden">Partida de xadrez</h1>

      <div ref={layoutRef} className="game-layout" inert={covered || undefined}>
        <div className="game-stage">
          <div className="game-chip-slot game-chip-slot--top">{chip(otherColor(orientation))}</div>
          {/* Keeps its room whatever anyone chose, so the board never changes size. */}
          <div className="game-thermo-slot">
            {mentorOn && (
              <Thermometer
                key={`thermo-${viewer.id}`}
                value={view.thermometer}
                orientation={orientation}
                enabled={view.settings.thermometer}
                className="game-thermo"
              />
            )}
          </div>
          <div className="game-board">
            <BoardView
              pieces={snapshot.pieces}
              orientation={orientation}
              selectedSquare={selection.selectedSquare}
              legalTargets={selection.legalTargets}
              lastMove={snapshot.lastMove}
              checkSquare={snapshot.checkSquare}
              movableColor={selection.movableColor}
              onSquareActivate={activateSquare}
              onDragMove={selection.onDragMove}
              overlays={mentorOn ? view.overlays : undefined}
              label={`Tabuleiro de xadrez, ${COLOR_NAME_PT[orientation]} embaixo`}
              focusResetKey={session.id}
              className="game-board-view"
            />
            {shownHint && (
              <p key={shownHint.id} className="game-hint" aria-hidden="true">
                {shownHint.lines.map((line) => (
                  <span key={line} className="game-hint-line">
                    {line}
                  </span>
                ))}
              </p>
            )}
            {slowNotice && (
              <SlowLoadingNotice
                onPlayWithFriend={playWithFriend}
                onFocusLost={() => boardEntry(layoutRef.current)?.focus({ preventScroll: true })}
              />
            )}
          </div>
          <div className="game-chip-slot game-chip-slot--bottom">{chip(orientation)}</div>
          {!wide && (
            <GameStatus
              snapshot={snapshot}
              resultText={resultText}
              perspective={perspective}
              className="game-status--compact"
            />
          )}
          {/* Held sideways, the bubble sits beside the board, under the opponent's chip. */}
          {mentorOn && sideways && (
            <MentorPeek
              key={`peek-${viewer.id}`}
              view={view}
              onExpand={panels.openSheet}
              suppressed={panels.sheetOpen}
              dismissFocusRef={mentorButtonRef}
              className="game-peek game-peek--side"
            />
          )}
        </div>

        {wide && (
          <aside className="game-side" aria-label="Lances e controles">
            {mentorOn && (
              <MentorCard
                key={`card-${viewer.id}`}
                view={view}
                actions={mentorActions}
                onOpenSettings={() => openMentorSettings(document.activeElement)}
                headingLevel={2}
                className="game-mentor"
              />
            )}
            <MoveHistory
              className="game-card game-history"
              history={history}
              sideToMove={turn}
              defaultExpanded
              headingLevel={2}
            />
            <div className="game-card game-controls" role="group" aria-label="Controles da partida">
              <GameStatus snapshot={snapshot} resultText={resultText} perspective={perspective} />
              {resultText && (
                <button type="button" className="btn btn-primary game-control" onClick={playAgain}>
                  <Icon name="replay" />
                  Jogar de novo
                </button>
              )}
              {resultText && (
                <button type="button" className="btn game-control" onClick={openSummary}>
                  <MentorIcon name="star" />
                  Ver meu resumo
                </button>
              )}
              <button type="button" className="btn game-control game-control--half" onClick={requestNewGame}>
                <Icon name="plus" />
                Nova partida
              </button>
              <button
                type="button"
                className="btn game-control game-control--half"
                onClick={undo}
                aria-disabled={canUndo ? undefined : true}
              >
                <Icon name="undo" />
                {/* In a span: when there is nothing to take back, the label fades, not the button. */}
                <span>Desfazer</span>
              </button>
              <button type="button" className="btn game-control game-control--half" onClick={flipBoard}>
                <Icon name="flip" />
                Virar tabuleiro
              </button>
              {viewer && (
                <button
                  ref={mentorControlRef}
                  type="button"
                  className="btn game-control game-control--half"
                  aria-haspopup="dialog"
                  aria-expanded={panels.settingsOpen}
                  onClick={(event) => openMentorSettings(event.currentTarget)}
                >
                  <MentorIcon name="sliders" />
                  Seu mentor
                </button>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Grows upwards from just above the bar (held sideways, it is beside the board instead). */}
      {mentorOn && !wide && !sideways && (
        <MentorPeek
          key={`peek-${viewer.id}`}
          view={view}
          onExpand={panels.openSheet}
          suppressed={panels.sheetOpen}
          dismissFocusRef={mentorButtonRef}
          className="game-peek"
        />
      )}

      {!wide && (
        <div className="game-actionbar" role="group" aria-label="Ações da partida" inert={covered || undefined}>
          {resultText && (
            <IconButton
              icon="replay"
              label="Jogar de novo"
              showLabel="stacked"
              variant="primary"
              className="game-action game-action--primary"
              onClick={playAgain}
            />
          )}
          <IconButton
            icon="undo"
            label="Desfazer"
            showLabel="stacked"
            variant="ghost"
            className="game-action"
            aria-disabled={canUndo ? undefined : true}
            onClick={undo}
          />
          {/* At most four buttons: "Virar" lives in the Menu, and "Dica" leaves when the game is over. */}
          {mentorOn && !resultText && (
            <MentorHintButton
              key={`hint-${viewer.id}`}
              view={view}
              onRequestHint={mentorActions.requestHint}
              className="game-action"
            />
          )}
          {mentorOn && (
            <MentorButton
              key={`mentor-${viewer.id}`}
              ref={mentorButtonRef}
              view={view}
              onOpen={panels.openSheet}
              expanded={panels.sheetOpen}
              className="game-action"
            />
          )}
          <IconButton
            ref={menuButtonRef}
            icon="menu"
            label="Menu"
            showLabel="stacked"
            variant="ghost"
            className="game-action"
            aria-haspopup="dialog"
            aria-expanded={menuOpen && !wide}
            onClick={() => setMenuOpen(true)}
          />
        </div>
      )}

      <BottomSheet
        open={menuOpen && !wide}
        onClose={() => setMenuOpen(false)}
        title="Menu"
        initialFocusRef={firstMenuItemRef}
        finalFocusRef={menuButtonRef}
        className="game-menu"
      >
        <button ref={firstMenuItemRef} type="button" className="game-menu-item" onClick={requestNewGame}>
          <Icon name="plus" className="game-menu-icon" />
          <span className="game-menu-label">Nova partida</span>
        </button>
        {resultText && (
          <button type="button" className="game-menu-item" onClick={openSummary}>
            <MentorIcon name="star" className="game-menu-icon" />
            <span className="game-menu-label">Ver meu resumo</span>
          </button>
        )}
        <button type="button" className="game-menu-item" onClick={flipFromMenu}>
          <Icon name="flip" className="game-menu-icon" />
          <span className="game-menu-label">Virar tabuleiro</span>
        </button>
        {viewer && (
          <button
            type="button"
            className="game-menu-item"
            aria-haspopup="dialog"
            onClick={() => openMentorSettings(menuButtonRef.current)}
          >
            <MentorIcon name="sliders" className="game-menu-icon" />
            <span className="game-menu-label">Seu mentor</span>
          </button>
        )}
        <MoveHistory
          className="game-menu-history"
          history={history}
          sideToMove={turn}
          defaultExpanded={false}
          headingLevel={3}
        />
        <button
          type="button"
          role="switch"
          aria-checked={preferences.theme === 'light'}
          className="game-menu-item"
          onClick={() => withViewTransition(toggleTheme)}
        >
          {/* Same icon language as the top bar: the sun is the "Claro" theme, the moon is "Noite". */}
          <Icon name="sun" className="game-menu-icon" />
          <span className="game-menu-label">Tema Claro</span>
          <span className="game-switch" aria-hidden="true" />
        </button>
      </BottomSheet>

      {mentorOn && !wide && (
        <MentorSheet
          key={`sheet-${viewer.id}`}
          open={panels.sheetOpen}
          onClose={panels.closeSheet}
          view={view}
          actions={mentorActions}
          onOpenSettings={() => openMentorSettings(mentorButtonRef.current)}
          finalFocusRef={focusTargets.mentorButton}
        />
      )}

      {viewer && mentorSeats.settings && (
        <MentorSettingsSheet
          key={`settings-${viewer.id}`}
          open={panels.settingsOpen}
          onClose={panels.closeSettings}
          value={mentorSeats.settings}
          onChange={(next) => setSeatSettings(viewer.id, next)}
          variant={wide ? 'dialog' : 'sheet'}
          finalFocusRef={focusTargets.settingsReturn}
        />
      )}

      {mentorOn && (
        <WarningDialog key={`warning-${viewer.id}`} warning={view.warning} onResolve={mentorActions.resolveWarning} />
      )}

      <NewGameDialog
        open={newGameOpen}
        config={session.config}
        inProgress={inProgress}
        onStart={startFromDialog}
        onClose={() => setNewGameOpen(false)}
        finalFocusRef={wide || covered ? undefined : menuButtonRef}
      />

      <Dialog
        open={errorOpen}
        onClose={() => {}}
        dismissible={false}
        role="alertdialog"
        title="Não consegui preparar o computador."
        description={failedAgain ? RETRY_FAILED_TEXT : ERROR_TEXT}
        initialFocusRef={retryButtonRef}
        finalFocusRef={afterErrorFocusRef}
        actions={
          <>
            {/* Busy, it stays focusable (aria-disabled), so the focus never drops to the page. */}
            <button
              ref={retryButtonRef}
              type="button"
              className="btn btn-primary game-retry"
              onClick={retryComputer}
              aria-disabled={retryBusy || undefined}
              aria-busy={retryBusy || undefined}
            >
              <Icon name="replay" />
              {retryBusy ? 'Tentando…' : 'Tentar de novo'}
            </button>
            <button type="button" className="btn" onClick={() => startGame(FRIEND_GAME)}>
              <Icon name="users" />
              Jogar com um amigo
            </button>
          </>
        }
      />

      <PromotionPicker
        open={selection.pendingPromotion !== null}
        color={selection.pendingPromotion?.color ?? turn}
        onChoose={selection.choosePromotion}
        onCancel={selection.cancelPromotion}
      />

      <GameOverDialog
        open={gameOver.open}
        result={result}
        sideToMove={turn}
        perspective={perspective}
        onPlayAgain={playAgain}
        onClose={gameOver.dismiss}
        extraActions={
          <button type="button" className="btn" onClick={openSummary}>
            <MentorIcon name="star" />
            Ver meu resumo
          </button>
        }
      />

      <SummaryFlow
        open={summaryOpen}
        onClose={() => setSummaryOpen(false)}
        seats={mentorSeats.seats}
        getSummary={mentor.getSummary}
        finalFocusRef={focusTargets.summaryReturn}
      />

      {friendGame && (
        <Curtain open={hotSeat.curtainOpen} turn={turn} onContinue={hotSeat.liftCurtain} finalFocusRef={focusTargets.board} />
      )}

      {covered && <PrivateSetupLayer key={session.id} onComplete={completeSetup} onCancel={requestNewGame} />}

      <LiveRegion announcement={announcement} />
    </div>
  )
}

/**
 * Name and second line of a chip. Between friends: the colors. Against the computer: "Você" (with
 * the human's color) and the personality, with "Computador" or what it is doing now.
 */
function chipIdentity(
  color: Color,
  session: Session,
  opponent: ComputerOpponent,
  playing: boolean,
): { name: string; caption?: string; activity?: string | null; activityDetail?: string | null } {
  if (session.config.opponent !== 'computer' || session.humanColor === null) return { name: COLOR_NAME_PT[color] }
  if (color === session.humanColor) return { name: 'Você', caption: COLOR_NAME_PT[color] }
  let activity: string | null = null
  let activityDetail: string | null = null
  if (playing && opponent.status === 'loading') {
    activity = 'Preparando o computador'
    if (opponent.progress !== null) activityDetail = `${Math.round(opponent.progress * 100)}%`
  } else if (playing && opponent.thinking) {
    activity = 'pensando'
  }
  return { name: PERSONALITIES[session.config.personality].name, caption: 'Computador', activity, activityDetail }
}

/** Whose turn it is, check, or the result: one short line with a small marker. */
function GameStatus({
  snapshot,
  resultText,
  perspective,
  className,
}: {
  snapshot: GameSnapshot
  resultText: ResultText | null
  perspective: Perspective | null
  className?: string
}) {
  const { turn, inCheck } = snapshot
  const tone = resultText ? 'over' : inCheck ? 'check' : 'turn'
  const text = resultText ? resultText.title : describeStatus(turn, inCheck, perspective)
  return (
    <p className={['game-status', `game-status--${tone}`, className].filter(Boolean).join(' ')}>
      {tone !== 'over' && (
        <span className={`game-status-dot game-status-dot--${tone === 'check' ? 'check' : turn}`} aria-hidden="true" />
      )}
      {text}
    </p>
  )
}

interface BoardHint {
  /** New for every hint, so the same hint shown twice replays its entrance. */
  id: number
  lines: readonly string[]
  ms: number
  /** The position the hint is about (it goes away with it), or null for the whole game. */
  position: GameSnapshot | null
}

/** A short hint shown over the board for a moment. */
function useBoardHint() {
  const [hint, setHint] = useState<BoardHint | null>(null)
  const nextId = useRef(0)
  useEffect(() => {
    if (!hint) return
    const timer = window.setTimeout(() => setHint(null), hint.ms)
    return () => window.clearTimeout(timer)
  }, [hint])
  const showHint = useCallback((lines: readonly string[], ms: number, position: GameSnapshot | null) => {
    nextId.current += 1
    setHint({ id: nextId.current, lines, ms, position })
  }, [])
  const clearHint = useCallback(() => setHint(null), [])
  return { hint, showHint, clearHint }
}

/**
 * "Está demorando um pouco.": the computer still loads on its turn. Calm words and another way to
 * play; the chip keeps showing the progress. If it goes away while it holds the keyboard focus
 * (the computer just got ready), the focus moves on instead of falling back to the page.
 */
function SlowLoadingNotice({ onPlayWithFriend, onFocusLost }: { onPlayWithFriend: () => void; onFocusLost: () => void }) {
  const titleId = useId()
  const ref = useRef<HTMLDivElement>(null)
  const onFocusLostRef = useRef(onFocusLost)
  useLayoutEffect(() => {
    onFocusLostRef.current = onFocusLost
  })
  useLayoutEffect(() => {
    const element = ref.current
    // Runs while the notice is still in the page, just before it is removed.
    return () => {
      if (element?.contains(document.activeElement)) onFocusLostRef.current()
    }
  }, [])
  return (
    <div ref={ref} className="game-notice" role="group" aria-labelledby={titleId}>
      <p id={titleId} className="game-notice-title">
        {SLOW_TITLE}
      </p>
      <p className="game-notice-text">{SLOW_TEXT}</p>
      <button type="button" className="btn game-notice-action" onClick={onPlayWithFriend}>
        <Icon name="users" />
        Jogar com um amigo
      </button>
    </div>
  )
}

/** Replays `moves` once, on mount. */
function useReplayMoves(api: ChessGameApi, moves: readonly string[] | undefined) {
  const replayed = useRef(false)
  const { moveFromNotation } = api
  useEffect(() => {
    if (replayed.current || !moves?.length) return
    replayed.current = true
    for (const move of moves) if (!moveFromNotation(move)) break
  }, [moveFromNotation, moves])
}

/** Opens the end-of-game dialog shortly after the game ends; "Ver tabuleiro" dismisses it. */
function useGameOverDialog(snapshot: GameSnapshot) {
  const [revealed, setRevealed] = useState<GameSnapshot | null>(null)
  const [dismissed, setDismissed] = useState<GameSnapshot | null>(null)
  const finished = snapshot.result !== null

  useEffect(() => {
    if (!finished) return
    const timer = window.setTimeout(() => setRevealed(snapshot), gameOverDelayMs())
    return () => window.clearTimeout(timer)
  }, [finished, snapshot])

  return {
    open: finished && revealed === snapshot && dismissed !== snapshot,
    dismiss: () => setDismissed(snapshot),
  }
}

/**
 * Tells screen readers where a newly selected piece can go, or that it cannot move now (the
 * board shows it with dots, or a short shake). Rule facts only, never mentor advice.
 */
function useSelectionAnnouncements(
  selection: MoveSelection,
  snapshot: GameSnapshot,
  announce: (text: string) => void,
) {
  const { selectedSquare, legalTargets, movableColor } = selection
  const announced = useRef<Square | null>(null)
  useEffect(() => {
    if (selectedSquare === announced.current) return
    announced.current = selectedSquare
    if (selectedSquare === null || movableColor === null) return
    const piece = snapshot.pieces.find((p) => p.square === selectedSquare)
    if (!piece) return
    const occupied = new Set(snapshot.pieces.map((p) => p.square))
    const targets = legalTargets.map((square) => ({ square, capture: occupied.has(square) }))
    announce(describeSelection(piece.type, selectedSquare, targets))
  }, [selectedSquare, legalTargets, movableColor, snapshot, announce])
}

/**
 * Announces every new move (and the result) to screen readers, whoever played it: the
 * computer's moves too ("O Calmo jogou o Cavalo para f6.").
 */
function useMoveAnnouncements(
  snapshot: GameSnapshot,
  announce: (text: string) => void,
  perspective: Perspective | null,
) {
  const previous = useRef(snapshot)
  useEffect(() => {
    const before = previous.current
    previous.current = snapshot
    if (before === snapshot || !snapshot.lastMove) return
    if (snapshot.history.length !== before.history.length + 1) return
    let text = describeMove(snapshot.lastMove, perspective)
    if (snapshot.result) text += ` ${describeResult(snapshot.result, snapshot.turn, perspective).announcement}`
    announce(text)
  }, [snapshot, announce, perspective])
}
