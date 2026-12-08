/**
 * Game screen, "Tabuleiro Vivo" layout: the board is the hero and the interface breathes around
 * it. Stage 1: two players on the same device, every rule from chess.js (useChessGame).
 *
 * Phones (< 960 px): board almost edge to edge, compact chips above and below, a status line and
 * a glass action bar within thumb reach (Desfazer, Virar, Menu). Held sideways, the chips move
 * beside the board and the action bar becomes a rail on the right. Tablets in portrait get
 * larger chips. Desktop: the board and a side column (move list, status and controls as glass
 * cards) centered together, opponent chip above the board and own chip below.
 *
 * Room kept for the next stages (see GameScreen.css):
 * - `.game-thermo-slot`: the thin vertical advantage thermometer right next to the board;
 * - the top of `.game-side`: the mentor card on desktop (history shrinks to make room);
 * - the action bar: "Dica" and "Mentor" buttons on phones;
 * - useMoveSelection's `beforeMove` (mentor warning) and `playerColors` (vs the computer).
 */
import { useEffect, useRef, useState } from 'react'
import { usePreferences } from '../../app/preferences'
import { withViewTransition } from '../../app/viewTransition'
import { COLOR_NAME_PT } from '../../game/pieceInfo'
import { otherColor, type Color, type GameSnapshot, type Square } from '../../game/types'
import { useChessGame, type ChessGameApi } from '../../game/useChessGame'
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
import { describeMove, describeResult, describeSelection, describeTurn, type ResultText } from '../game/gameText'
import { MoveHistory } from '../game/MoveHistory'
import { PlayerChip, type PlayerOutcome } from '../game/PlayerChip'
import { PromotionPicker } from '../game/PromotionPicker'
import { useMoveSelection, type MoveSelection } from '../game/useMoveSelection'
import './GameScreen.css'

export interface GameScreenProps {
  /** Starting position in FEN (default: the initial position). "Nova partida" returns to it. */
  initialFen?: string
  /** Moves (SAN or UCI) replayed once when the screen mounts: resuming a game, demos, tests. */
  initialMoves?: readonly string[]
}

/** Same breakpoint as GameScreen.css. */
export const WIDE_LAYOUT_QUERY = '(min-width: 960px)'
/** Tablets in portrait (and other roomy screens below 960 px): larger chips. Same as the CSS. */
export const ROOMY_LAYOUT_QUERY = '(min-width: 600px) and (min-height: 600px)'
/** Local mode takes back one half-move; against the computer (stage 2) it will be two. */
const UNDO_PLIES = 1
/**
 * Lets the final move land on the board before the end-of-game dialog covers it. Built from the
 * duration tokens (about 0.8 s), so prefers-reduced-motion, which shrinks them, removes the wait.
 */
function gameOverDelayMs(): number {
  return readDurationToken('--dur-slow', 520) + readDurationToken('--dur-medium', 280)
}

export function GameScreen({ initialFen, initialMoves }: GameScreenProps) {
  const api = useChessGame(initialFen)
  const { snapshot } = api
  const { history, result, turn } = snapshot
  useReplayMoves(api, initialMoves)

  const wide = useMediaQuery(WIDE_LAYOUT_QUERY)
  const roomy = useMediaQuery(ROOMY_LAYOUT_QUERY)
  const { preferences, toggleTheme } = usePreferences()
  const { announcement, announce } = useAnnouncer()
  const selection = useMoveSelection(api)
  const gameOver = useGameOverDialog(snapshot)
  useMoveAnnouncements(snapshot, announce)
  useSelectionAnnouncements(selection, snapshot, announce)

  const [orientation, setOrientation] = useState<Color>('w')
  const [menuOpen, setMenuOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  // The menu sheet only exists on narrow layouts: going wide closes it for good (it must not
  // pop open again by itself when the screen gets narrow later).
  if (wide && menuOpen) setMenuOpen(false)
  const layoutRef = useRef<HTMLDivElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const keepPlayingRef = useRef<HTMLButtonElement>(null)
  const firstMenuItemRef = useRef<HTMLButtonElement>(null)
  useSizeVariables(layoutRef, '--game-w', '--game-h')

  const canUndo = history.length > 0
  const inProgress = history.length > 0 && result === null
  const resultText = result ? describeResult(result, turn) : null

  function undo() {
    const undone = api.undo(UNDO_PLIES)
    const back = undone[undone.length - 1]
    if (back) announce(`Lance desfeito. Vez das ${COLOR_NAME_PT[back.color]}.`)
  }

  function startNewGame() {
    setConfirmOpen(false)
    setMenuOpen(false)
    api.reset()
    announce(`Nova partida. As ${COLOR_NAME_PT[api.game.turn()]} começam.`)
  }

  function requestNewGame() {
    setMenuOpen(false)
    if (inProgress) setConfirmOpen(true)
    else startNewGame()
  }

  function flipBoard() {
    const next = otherColor(orientation)
    setOrientation(next)
    announce(`Tabuleiro virado: ${COLOR_NAME_PT[next]} embaixo.`)
  }

  /** A tap on the other side's piece does nothing on the board: say whose turn it is. */
  function activateSquare(square: Square) {
    const mover = selection.movableColor
    const piece = snapshot.pieces.find((p) => p.square === square)
    if (mover !== null && piece && piece.color !== mover && !selection.legalTargets.includes(square)) {
      announce(describeTurn(mover))
    }
    selection.onSquareActivate(square)
  }

  const outcomeOf = (color: Color): PlayerOutcome | null => {
    if (!result) return null
    if (result.winner === null) return 'draw'
    return result.winner === color ? 'won' : 'lost'
  }

  const chip = (color: Color) => (
    <PlayerChip
      color={color}
      name={COLOR_NAME_PT[color]}
      isTurn={result === null && turn === color}
      inCheck={result === null && snapshot.inCheck && turn === color}
      captured={snapshot.capturedBy[color]}
      advantage={color === 'w' ? snapshot.materialBalance : -snapshot.materialBalance}
      outcome={outcomeOf(color)}
      size={wide || roomy ? 'md' : 'sm'}
    />
  )

  return (
    <div className={`game-screen ${wide ? 'game-screen--wide' : 'game-screen--compact'}`}>
      <h1 className="visually-hidden">Partida de xadrez</h1>

      <div ref={layoutRef} className="game-layout">
        <div className="game-stage">
          <div className="game-chip-slot game-chip-slot--top">{chip(otherColor(orientation))}</div>
          {/* Stage 3: the advantage thermometer lives here, right next to the board. */}
          <div className="game-thermo-slot" aria-hidden="true" />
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
              label={`Tabuleiro de xadrez, ${COLOR_NAME_PT[orientation]} embaixo`}
              className="game-board-view"
            />
          </div>
          <div className="game-chip-slot game-chip-slot--bottom">{chip(orientation)}</div>
          {!wide && <GameStatus snapshot={snapshot} resultText={resultText} className="game-status--compact" />}
        </div>

        {wide && (
          <aside className="game-side" aria-label="Lances e controles">
            {/* Stage 3: the mentor card goes here, above the move list. */}
            <MoveHistory
              className="game-card game-history"
              history={history}
              sideToMove={turn}
              defaultExpanded
              headingLevel={2}
            />
            <div className="game-card game-controls" role="group" aria-label="Controles da partida">
              <GameStatus snapshot={snapshot} resultText={resultText} />
              <button
                type="button"
                className={resultText ? 'btn btn-primary game-control' : 'btn game-control'}
                onClick={requestNewGame}
              >
                <Icon name={resultText ? 'replay' : 'plus'} />
                {resultText ? 'Jogar de novo' : 'Nova partida'}
              </button>
              <button type="button" className="btn game-control" onClick={undo} disabled={!canUndo}>
                <Icon name="undo" />
                Desfazer
              </button>
              <button type="button" className="btn game-control" onClick={flipBoard}>
                <Icon name="flip" />
                Virar tabuleiro
              </button>
            </div>
          </aside>
        )}
      </div>

      {!wide && (
        <div className="game-actionbar" role="group" aria-label="Ações da partida">
          {resultText && (
            <IconButton
              icon="replay"
              label="Jogar de novo"
              showLabel="stacked"
              variant="primary"
              className="game-action game-action--primary"
              onClick={startNewGame}
            />
          )}
          <IconButton
            icon="undo"
            label="Desfazer"
            showLabel="stacked"
            variant="ghost"
            className="game-action"
            disabled={!canUndo}
            onClick={undo}
          />
          <IconButton
            icon="flip"
            label="Virar"
            aria-label="Virar tabuleiro"
            showLabel="stacked"
            variant="ghost"
            className="game-action"
            onClick={flipBoard}
          />
          {/* Stage 3: "Dica" and "Mentor" buttons join here; on narrow phones "Virar" then moves into
              the Menu sheet, so the bar keeps at most four buttons. */}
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

      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        role="alertdialog"
        title="Começar uma nova partida?"
        description="A partida atual vai terminar e os lances serão apagados."
        initialFocusRef={keepPlayingRef}
        finalFocusRef={wide ? undefined : menuButtonRef}
        actions={
          <>
            <button ref={keepPlayingRef} type="button" className="btn" onClick={() => setConfirmOpen(false)}>
              Continuar jogando
            </button>
            <button type="button" className="btn btn-primary" onClick={startNewGame}>
              Nova partida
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
        onPlayAgain={startNewGame}
        onClose={gameOver.dismiss}
      />

      <LiveRegion announcement={announcement} />
    </div>
  )
}

/** Whose turn it is, check, or the result: one short line with a small marker. */
function GameStatus({
  snapshot,
  resultText,
  className,
}: {
  snapshot: GameSnapshot
  resultText: ResultText | null
  className?: string
}) {
  const { turn, inCheck } = snapshot
  const tone = resultText ? 'over' : inCheck ? 'check' : 'turn'
  const text = resultText
    ? resultText.title
    : inCheck
      ? `Xeque! Vez das ${COLOR_NAME_PT[turn]}.`
      : `Vez das ${COLOR_NAME_PT[turn]}`
  return (
    <p className={['game-status', `game-status--${tone}`, className].filter(Boolean).join(' ')}>
      {tone !== 'over' && (
        <span className={`game-status-dot game-status-dot--${tone === 'check' ? 'check' : turn}`} aria-hidden="true" />
      )}
      {text}
    </p>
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

/** Announces every new move (and the result) to screen readers, whoever played it. */
function useMoveAnnouncements(snapshot: GameSnapshot, announce: (text: string) => void) {
  const previous = useRef(snapshot)
  useEffect(() => {
    const before = previous.current
    previous.current = snapshot
    if (before === snapshot || !snapshot.lastMove) return
    if (snapshot.history.length !== before.history.length + 1) return
    let text = describeMove(snapshot.lastMove)
    if (snapshot.result) text += ` ${describeResult(snapshot.result, snapshot.turn).announcement}`
    announce(text)
  }, [snapshot, announce])
}
