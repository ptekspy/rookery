import { ParseError, errorMessage, isNotImplemented } from '../core/errors';
import { parseFen, startPosition, toFen, validatePosition } from '../core/fen';
import { makeMove, moveToCoord, movesEqual, plainMove } from '../core/move';
import type { Color, Move, Position, PromotionPiece, Square } from '../core/types';
import type { ChessState } from '../engine/chessGame';
import { getLevel, limitsForLevel } from '../engine/levels';
import type { ChessRules } from '../engine/rules';
import { GameClock } from '../game/clock';
import { otherSeat, resultToken, type Seat } from '../game/game';
import { SearchCancelledError, type BotSearchRequest } from '../worker/client';
import type { SearchDone } from '../worker/protocol';
import { sandboxLabel, sandboxMove, sandboxNeedsPromotion, sandboxRefusal } from './sandbox';
import type { GameSetup, Settings } from './settings';
import { isAtLiveEnd, liveEntry, playerKind, positionHistory, shownEntry, type TimelineEntry } from './state';
import type { NavigateTarget, UiStore } from './store';
import { engineMissingBanner } from './text';

/** What the controller needs from the bot worker client. */
export interface BotService {
  search(request: BotSearchRequest<ChessState, Move>): Promise<SearchDone<Move>>;
  cancel(): void;
}

export interface ControllerDeps {
  readonly rules: ChessRules;
  readonly store: UiStore;
  /** Current settings; read on demand so changes apply immediately. */
  readonly settings: () => Settings;
  /** Null when workers are unavailable. */
  readonly bots: BotService | null;
  /** Monotonic milliseconds for the game clock. */
  readonly now: () => number;
  /** Seed source for bot searches. */
  readonly nextSeed?: () => number;
}

function seatOf(color: Color): Seat {
  return color === 'w' ? 0 : 1;
}

/**
 * Coordinates the game: turns user gestures into moves, consults the rules,
 * runs the clock and asks the bot worker for moves. It contains no DOM code;
 * views call its methods and render from the store.
 *
 * Whenever the rules throw NotImplementedError the controller switches the
 * interface to sandbox mode and explains why, instead of failing.
 */
export class GameController {
  private clock: GameClock | null = null;
  private searchToken = 0;
  private seedCounter = 1;

  constructor(private readonly deps: ControllerDeps) {}

  private get store(): UiStore {
    return this.deps.store;
  }

  // --- game lifecycle -----------------------------------------------------

  newGame(setup: GameSetup, position: Position = startPosition()): void {
    this.cancelSearch();
    const { store } = this;
    const { clock } = setup;
    this.clock = clock ? new GameClock(clock, this.deps.now) : null;

    // Probe the engine with the position we are about to show.
    let check = false;
    const probe = this.guard(() => {
      this.deps.rules.legalMoves(position);
      return true;
    });
    if (probe === true) {
      store.dispatch({ type: 'mode/set', mode: 'engine' });
      if (store.state.banner?.kind === 'engine-missing') store.dispatch({ type: 'banner/dismissed' });
      check = this.optional(() => this.deps.rules.isCheck(position), false);
    }

    const humanPlaysBlackOnly = setup.white === 'bot' && setup.black === 'human';
    const orientation: Color = this.deps.settings().autoFlip && humanPlaysBlackOnly ? 'b' : 'w';
    store.dispatch({ type: 'game/started', setup, position, orientation, check });
    if (this.checkGameOver()) return;
    this.requestBotMove();
  }

  /** Start a new game with the current setup from a FEN string. Returns whether it was accepted. */
  loadFen(text: string): boolean {
    let position: Position;
    try {
      position = parseFen(text);
    } catch (error) {
      const message = error instanceof ParseError ? error.message : errorMessage(error);
      this.store.dispatch({ type: 'fen/rejected', message });
      return false;
    }
    const problems = validatePosition(position);
    if (problems.length > 0) {
      this.store.dispatch({ type: 'fen/rejected', message: problems[0] as string });
      return false;
    }
    this.newGame(this.store.state.setup, position);
    return true;
  }

  /** FEN of the position on display. */
  currentFen(): string {
    return toFen(shownEntry(this.store.state).position);
  }

  // --- user gestures ------------------------------------------------------

  /** Whether the piece on `square` may be picked up right now. */
  canPickUp(square: Square): boolean {
    const state = this.store.state;
    const piece = shownEntry(state).position.board[square];
    if (!piece || state.pendingPromotion) return false;
    if (state.mode === 'sandbox') return true;
    if (state.gameOver || state.thinking || !isAtLiveEnd(state)) return false;
    const turn = liveEntry(state).position.turn;
    return piece.color === turn && playerKind(state, turn) === 'human';
  }

  clickSquare(square: Square): void {
    const state = this.store.state;
    if (state.pendingPromotion) {
      this.store.dispatch({ type: 'promotion/cancelled' });
      return;
    }
    const selected = state.selected;
    if (selected === null) {
      if (this.canPickUp(square)) this.select(square);
      return;
    }
    if (square === selected) {
      this.store.dispatch({ type: 'selection/cleared' });
      return;
    }
    const board = shownEntry(state).position.board;
    const sameColour = board[square] && board[square]?.color === board[selected]?.color;
    if (sameColour && this.canPickUp(square)) {
      this.select(square);
      return;
    }
    this.tryMove(selected, square);
  }

  /** A drag is starting on `square`. Returns false if the piece cannot be picked up. */
  beginDrag(square: Square): boolean {
    if (!this.canPickUp(square)) return false;
    if (this.store.state.selected !== square) this.select(square);
    return true;
  }

  /** A dragged piece was released over `to` (null: outside the board). */
  drop(from: Square, to: Square | null): void {
    if (to === null || to === from) {
      this.store.dispatch({ type: 'selection/cleared' });
      return;
    }
    this.tryMove(from, to);
  }

  choosePromotion(piece: PromotionPiece): void {
    const pending = this.store.state.pendingPromotion;
    if (!pending) return;
    this.commitMove(makeMove(pending.from, pending.to, piece));
  }

  cancelPromotion(): void {
    this.store.dispatch({ type: 'promotion/cancelled' });
  }

  navigate(to: NavigateTarget): void {
    this.store.dispatch({ type: 'timeline/navigated', to });
  }

  flip(): void {
    this.store.dispatch({ type: 'board/flipped' });
  }

  /**
   * Take back the last move. Against a bot this also takes back the bot's
   * reply, so the human is to move again. Clock time is not refunded.
   */
  undo(): void {
    const state = this.store.state;
    if (state.timeline.length <= 1) return;
    const wasThinking = state.thinking;
    this.cancelSearch();
    const turn = liveEntry(state).position.turn;
    const againstBot = playerKind(state, turn) === 'human' && playerKind(state, turn === 'w' ? 'b' : 'w') === 'bot';
    const plies = againstBot && !wasThinking && state.mode === 'engine' && state.timeline.length > 2 ? 2 : 1;
    this.store.dispatch({ type: 'move/undone', plies });
    const after = this.store.state;
    if (this.clock && after.timeline.length > 1) {
      this.clock.start(seatOf(liveEntry(after).position.turn));
    } else if (this.clock && after.setup.clock) {
      this.clock = new GameClock(after.setup.clock, this.deps.now);
    }
    this.publishClock();
    this.requestBotMove();
  }

  /** Advance the clock display and detect a fallen flag. Call a few times per second. */
  tick(): void {
    const state = this.store.state;
    if (!this.clock || state.gameOver) return;
    const flagged = this.clock.flagged();
    this.publishClock();
    if (flagged !== null) {
      this.cancelSearch();
      this.clock.stop();
      this.store.dispatch({
        type: 'game/over',
        gameOver: { result: resultToken({ winner: otherSeat(flagged), reason: 'time' }), reason: 'time' },
      });
    }
  }

  dispose(): void {
    this.cancelSearch();
    this.clock?.stop();
  }

  // --- internals ----------------------------------------------------------

  private select(square: Square): void {
    const state = this.store.state;
    let targets: Square[] = [];
    if (state.mode === 'engine') {
      const position = liveEntry(state).position;
      const moves = this.guard(() => this.deps.rules.legalMoves(position));
      if (moves) targets = [...new Set(moves.filter((move) => move.from === square).map((move) => move.to))];
    }
    this.store.dispatch({ type: 'square/selected', square, targets });
  }

  private tryMove(from: Square, to: Square): void {
    const state = this.store.state;
    const autoQueen = this.deps.settings().autoQueen;

    if (state.mode === 'engine') {
      const position = liveEntry(state).position;
      const moves = this.guard(() => this.deps.rules.legalMoves(position));
      if (moves) {
        const candidates = moves.filter((move) => move.from === from && move.to === to);
        const first = candidates[0];
        if (!first) {
          this.store.dispatch({ type: 'selection/cleared' });
        } else if (first.promotion === undefined) {
          this.commitMove(plainMove(first));
        } else if (autoQueen) {
          this.commitMove(makeMove(from, to, 'q'));
        } else {
          this.store.dispatch({ type: 'promotion/requested', from, to });
        }
        return;
      }
      // The engine turned out to be missing: guard() has switched to sandbox mode.
    }

    const position = shownEntry(this.store.state).position;
    if (sandboxRefusal(position, from, to) !== null) {
      this.store.dispatch({ type: 'selection/cleared' });
    } else if (!sandboxNeedsPromotion(position, from, to)) {
      this.commitMove(makeMove(from, to));
    } else if (autoQueen) {
      this.commitMove(makeMove(from, to, 'q'));
    } else {
      this.store.dispatch({ type: 'promotion/requested', from, to });
    }
  }

  private commitMove(move: Move): void {
    const state = this.store.state;
    let entry: TimelineEntry | null = null;
    let mover: Color;

    if (state.mode === 'engine') {
      const position = liveEntry(state).position;
      mover = position.turn;
      const next = this.guard(() => this.deps.rules.makeMove(position, move));
      if (next) {
        entry = {
          position: next,
          move,
          label: this.optional(() => this.deps.rules.toSan(position, move), sandboxLabel(position, move)),
          check: this.optional(() => this.deps.rules.isCheck(next), false),
        };
      }
    }
    if (!entry) {
      const position = shownEntry(this.store.state).position;
      const piece = position.board[move.from];
      if (!piece || sandboxRefusal(position, move.from, move.to) !== null) {
        this.store.dispatch({ type: 'selection/cleared' });
        return;
      }
      mover = piece.color;
      entry = {
        position: sandboxMove(position, move.from, move.to, move.promotion),
        move,
        label: sandboxLabel(position, move),
        check: false,
      };
    }

    this.store.dispatch({ type: 'move/played', entry });
    this.punchClock(mover!);
    if (this.checkGameOver()) return;
    this.requestBotMove();
  }

  /** In engine mode, ask the rules whether the game has ended and record it. */
  private checkGameOver(): boolean {
    const state = this.store.state;
    if (state.mode !== 'engine') return false;
    const outcome = this.optional(() => this.deps.rules.outcome(positionHistory(state)), null);
    if (!outcome) return false;
    this.clock?.stop();
    this.publishClock();
    this.store.dispatch({ type: 'game/over', gameOver: { result: resultToken(outcome), reason: outcome.reason } });
    return true;
  }

  private punchClock(mover: Color): void {
    if (!this.clock || this.store.state.gameOver) return;
    const seat = seatOf(mover);
    // The first move of the game starts the opponent's clock without charging the mover.
    if (this.clock.snapshot().running === seat) this.clock.press();
    else this.clock.start(otherSeat(seat));
    this.publishClock();
  }

  private publishClock(): void {
    if (!this.clock) return;
    const snapshot = this.clock.snapshot();
    this.store.dispatch({
      type: 'clocks/updated',
      clocks: { remainingMs: snapshot.remainingMs, running: snapshot.running },
    });
  }

  private requestBotMove(): void {
    const state = this.store.state;
    if (state.mode !== 'engine' || state.gameOver || !isAtLiveEnd(state)) return;
    const turn = liveEntry(state).position.turn;
    if (playerKind(state, turn) !== 'bot') return;
    const bots = this.deps.bots;
    if (!bots) {
      this.store.dispatch({
        type: 'banner/shown',
        banner: { kind: 'error', title: 'Bots unavailable', text: 'This browser cannot start the bot worker.' },
      });
      return;
    }

    const levelNumber = turn === 'w' ? state.setup.whiteLevel : state.setup.blackLevel;
    const level = getLevel(levelNumber);
    const setupClock = state.setup.clock;
    const limits = limitsForLevel(
      levelNumber,
      this.clock && setupClock
        ? {
            remainingMs: this.clock.remainingMs(seatOf(turn)),
            incrementMs: setupClock.incrementMs,
            ply: state.timeline.length - 1,
          }
        : undefined,
    );
    const token = ++this.searchToken;
    const toCoords = (pv: readonly Move[]): string[] => pv.map(moveToCoord);
    this.store.dispatch({ type: 'bot/thinking', thinking: true });

    bots
      .search({
        bot: level.bot,
        state: { history: positionHistory(state) },
        limits,
        seed: this.deps.nextSeed ? this.deps.nextSeed() : this.seedCounter++,
        onInfo: (info) => {
          if (token !== this.searchToken) return;
          this.store.dispatch({
            type: 'bot/info',
            info: { bot: level.bot, depth: info.depth, score: info.score, nodes: info.nodes, elapsedMs: info.elapsedMs, pv: toCoords(info.pv) },
          });
        },
      })
      .then((result) => {
        if (token !== this.searchToken) return;
        this.store.dispatch({ type: 'bot/thinking', thinking: false });
        this.store.dispatch({
          type: 'bot/info',
          info: { bot: level.bot, depth: result.depth, score: result.score, nodes: result.nodes, elapsedMs: result.elapsedMs, pv: toCoords(result.pv) },
        });
        const position = liveEntry(this.store.state).position;
        const legal = this.guard(() => this.deps.rules.legalMoves(position));
        if (!legal) return;
        if (!legal.some((candidate) => movesEqual(candidate, result.move))) {
          this.showError('Bot error', `Bot "${level.bot}" returned the illegal move ${moveToCoord(result.move)}.`);
          return;
        }
        this.commitMove(plainMove(result.move));
      })
      .catch((error: unknown) => {
        if (error instanceof SearchCancelledError || token !== this.searchToken) return;
        this.store.dispatch({ type: 'bot/thinking', thinking: false });
        if (isNotImplemented(error)) this.enterSandbox(errorMessage(error));
        else this.showError('Bot error', errorMessage(error));
      });
  }

  private cancelSearch(): void {
    this.searchToken += 1;
    this.deps.bots?.cancel();
    if (this.store.state.thinking) this.store.dispatch({ type: 'bot/thinking', thinking: false });
  }

  /**
   * Run something essential that needs the engine. If the engine is not
   * implemented, switch to sandbox mode and return null; any other failure
   * is shown as an error banner.
   */
  private guard<T>(action: () => T): T | null {
    try {
      return action();
    } catch (error) {
      if (isNotImplemented(error)) this.enterSandbox(errorMessage(error));
      else this.showError('Engine error', errorMessage(error));
      return null;
    }
  }

  /**
   * Run something the interface can live without (SAN, check detection,
   * game-end detection). A missing implementation is reported in the banner
   * but play continues with `fallback`.
   */
  private optional<T>(action: () => T, fallback: T): T {
    try {
      return action();
    } catch (error) {
      if (isNotImplemented(error)) {
        this.store.dispatch({
          type: 'banner/shown',
          banner: {
            kind: 'engine-missing',
            title: 'Engine partly implemented',
            text: `${errorMessage(error)}. Play continues without it.`,
          },
        });
      } else {
        this.showError('Engine error', errorMessage(error));
      }
      return fallback;
    }
  }

  private enterSandbox(feature: string): void {
    this.searchToken += 1;
    this.deps.bots?.cancel();
    this.store.dispatch({ type: 'mode/set', mode: 'sandbox' });
    this.store.dispatch({ type: 'banner/shown', banner: engineMissingBanner(feature.replace(/^Not implemented: /, '')) });
  }

  private showError(title: string, text: string): void {
    this.store.dispatch({ type: 'banner/shown', banner: { kind: 'error', title, text } });
  }
}
