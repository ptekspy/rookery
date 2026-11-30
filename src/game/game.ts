/**
 * Game-agnostic contracts.
 *
 * The clocks, the bot registry, the match and tournament runners and the
 * worker protocol are written against these interfaces only. Chess plugs in
 * through `src/engine/chessGame.ts`; the unit tests plug in a tiny counting
 * game, which is how all of that machinery is tested without any chess logic.
 */

/** 0 is the player who moves first (White in chess), 1 the other. */
export type Seat = 0 | 1;

export function otherSeat(seat: Seat): Seat {
  return seat === 0 ? 1 : 0;
}

export interface Outcome {
  /** The winning seat, or null for a draw. */
  readonly winner: Seat | null;
  /** Short machine-friendly reason: "checkmate", "stalemate", "time", ... */
  readonly reason: string;
}

/**
 * A two-player, turn-based, perfect-information game.
 *
 * `S` is an immutable state value that carries everything needed to judge the
 * game, including any history the rules depend on (repetition, for chess).
 * `M` is a move.
 */
export interface Game<S, M> {
  /** Stable identifier, e.g. "chess". */
  readonly id: string;
  /** Display names of the two seats, first mover first. */
  readonly seatNames: readonly [string, string];

  initialState(): S;
  toMove(state: S): Seat;
  /** All legal moves. Empty exactly when {@link outcome} is non-null or the mover is stuck. */
  legalMoves(state: S): M[];
  /** The state after `move`. Must not mutate `state`. May assume the move is legal. */
  play(state: S, move: M): S;
  /** Null while the game is in progress. */
  outcome(state: S): Outcome | null;
  /** Human notation for `move` played in `state` (SAN for chess). */
  notate(state: S, move: M): string;
  sameMove(a: M, b: M): boolean;
}

/** PGN-style result token from the first mover's point of view. */
export type ResultToken = '1-0' | '0-1' | '1/2-1/2' | '*';

export function resultToken(outcome: Outcome | null): ResultToken {
  if (!outcome) return '*';
  if (outcome.winner === null) return '1/2-1/2';
  return outcome.winner === 0 ? '1-0' : '0-1';
}

/** Whether `move` is one of the legal moves of `state`. */
export function isLegalIn<S, M>(game: Game<S, M>, state: S, move: M): boolean {
  return game.legalMoves(state).some((candidate) => game.sameMove(candidate, move));
}
