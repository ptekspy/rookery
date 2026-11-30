import { isNotImplemented, errorMessage } from '../core/errors';
import { Adjudicator, type AdjudicationConfig } from './adjudication';
import { GameClock } from './clock';
import { otherSeat, type Game, type Outcome, type Seat } from './game';
import { defaultContext, type SearchLimits, type Searcher } from './searcher';

export type TimeControl =
  /** A fixed budget for every move. */
  | { readonly kind: 'movetime'; readonly moveTimeMs: number }
  /** A game clock with increment. */
  | { readonly kind: 'clock'; readonly initialMs: number; readonly incrementMs: number }
  /** A fixed search depth; time is not limited. */
  | { readonly kind: 'depth'; readonly depth: number }
  /** A fixed node budget; time is not limited. */
  | { readonly kind: 'nodes'; readonly nodes: number };

export type Termination =
  /** The rules of the game ended it. */
  | 'normal'
  /** A player exceeded its time. */
  | 'time'
  /** A player returned a move that is not legal. */
  | 'illegal-move'
  /** A player threw an exception. */
  | 'error'
  /** Ended early by score adjudication. */
  | 'adjudication'
  /** Reached the ply limit and was declared drawn. */
  | 'max-plies';

export interface MoveRecord<M> {
  readonly move: M;
  readonly notation: string;
  readonly seat: Seat;
  readonly elapsedMs: number;
  readonly nodes: number;
  readonly depth: number;
  readonly score: number | null;
  /** Clock after the move, when a game clock is in use. */
  readonly remainingMs: number | null;
}

export interface GameRecord<S, M> {
  readonly startState: S;
  /** Moves made before the players took over (the opening), as notation. */
  readonly openingNotation: readonly string[];
  readonly moves: ReadonlyArray<MoveRecord<M>>;
  readonly finalState: S;
  readonly outcome: Outcome;
  readonly termination: Termination;
  /** Human-readable detail for abnormal terminations. */
  readonly detail: string;
}

export interface MatchOptions<S, M> {
  readonly game: Game<S, M>;
  /** The two players indexed by seat. */
  readonly players: readonly [Searcher<S, M>, Searcher<S, M>];
  readonly timeControl: TimeControl;
  /** Monotonic clock. Defaults to performance.now. */
  readonly now?: () => number;
  /** Start from this state instead of the game's initial state. */
  readonly startState?: S;
  /** Moves to play from the start state before the players take over. */
  readonly openingMoves?: readonly M[];
  /** Declare a draw after this many plies have been played by the players. */
  readonly maxPlies?: number;
  readonly adjudication?: AdjudicationConfig;
  /**
   * In movetime mode a move may overrun its budget by this much before it is
   * a loss on time. Timers in a garbage-collected runtime are not exact, so
   * the default is forgiving.
   */
  readonly moveTimeGraceMs?: number;
  readonly onMove?: (record: MoveRecord<M>, state: S) => void;
}

const DEFAULT_MAX_PLIES = 1000;
const DEFAULT_GRACE_MS = 50;

function limitsFor(control: TimeControl, clock: GameClock | null, seat: Seat): SearchLimits {
  switch (control.kind) {
    case 'movetime':
      return { moveTimeMs: control.moveTimeMs };
    case 'clock':
      return { remainingMs: clock ? clock.remainingMs(seat) : control.initialMs, incrementMs: control.incrementMs };
    case 'depth':
      return { depth: control.depth };
    case 'nodes':
      return { nodes: control.nodes };
  }
}

/**
 * Play one game between two searchers and return its full record.
 *
 * The runner is the referee: it validates every move against the game's
 * legal moves, enforces the time control and converts crashes, illegal moves
 * and time losses into forfeits. A NotImplementedError is the one exception
 * that is rethrown, because it means the bot does not exist yet rather than
 * that it lost.
 */
export function playGame<S, M>(options: MatchOptions<S, M>): GameRecord<S, M> {
  const { game, players, timeControl } = options;
  const now = options.now ?? defaultContext<M>().now;
  const maxPlies = options.maxPlies ?? DEFAULT_MAX_PLIES;
  const grace = options.moveTimeGraceMs ?? DEFAULT_GRACE_MS;
  const context = { now };

  const startState = options.startState ?? game.initialState();
  let state = startState;
  const openingNotation: string[] = [];
  for (const move of options.openingMoves ?? []) {
    openingNotation.push(game.notate(state, move));
    state = game.play(state, move);
  }

  const clock =
    timeControl.kind === 'clock'
      ? new GameClock({ initialMs: timeControl.initialMs, incrementMs: timeControl.incrementMs }, now)
      : null;
  const adjudicator = options.adjudication ? new Adjudicator(options.adjudication) : null;
  const moves: Array<MoveRecord<M>> = [];
  players[0].reset?.();
  players[1].reset?.();

  const finish = (outcome: Outcome, termination: Termination, detail = ''): GameRecord<S, M> => {
    clock?.stop();
    return { startState, openingNotation, moves, finalState: state, outcome, termination, detail };
  };
  const forfeit = (seat: Seat, termination: Termination, detail: string): GameRecord<S, M> =>
    finish({ winner: otherSeat(seat), reason: termination }, termination, detail);

  for (;;) {
    const natural = game.outcome(state);
    if (natural) return finish(natural, 'normal');
    if (moves.length >= maxPlies) {
      return finish({ winner: null, reason: 'max-plies' }, 'max-plies', `No result after ${maxPlies} plies`);
    }

    const seat = game.toMove(state);
    const player = players[seat];
    const limits = limitsFor(timeControl, clock, seat);
    clock?.start(seat);
    const startedAt = now();
    let result;
    try {
      result = player.search(state, limits, context);
    } catch (error) {
      if (isNotImplemented(error)) throw error;
      return forfeit(seat, 'error', `${player.name} threw: ${errorMessage(error)}`);
    }
    const elapsedMs = now() - startedAt;

    if (clock) {
      clock.press();
      if (clock.flagged() === seat) {
        return forfeit(seat, 'time', `${player.name} ran out of time`);
      }
    } else if (timeControl.kind === 'movetime' && elapsedMs > timeControl.moveTimeMs + grace) {
      return forfeit(
        seat,
        'time',
        `${player.name} used ${Math.round(elapsedMs)} ms of a ${timeControl.moveTimeMs} ms move time`,
      );
    }

    const legal = game.legalMoves(state).find((candidate) => game.sameMove(candidate, result.move));
    if (legal === undefined) {
      return forfeit(seat, 'illegal-move', `${player.name} played an illegal move`);
    }

    const record: MoveRecord<M> = {
      move: legal,
      notation: game.notate(state, legal),
      seat,
      elapsedMs,
      nodes: result.nodes,
      depth: result.depth,
      score: result.score,
      remainingMs: clock ? clock.remainingMs(seat) : null,
    };
    state = game.play(state, legal);
    moves.push(record);
    options.onMove?.(record, state);

    if (adjudicator) {
      // The rules always take precedence over an adjudicated result.
      const natural2 = game.outcome(state);
      if (natural2) return finish(natural2, 'normal');
      const adjudicated = adjudicator.record(seat, result.score);
      if (adjudicated) return finish(adjudicated, 'adjudication', 'Adjudicated on reported scores');
    }
  }
}
