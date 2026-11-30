/**
 * Limits for one search. Any combination may be present; a searcher must stop
 * at whichever limit is reached first. With no limits at all a searcher should
 * pick a sensible small default rather than run forever.
 */
export interface SearchLimits {
  /** Fixed wall-clock budget for this move in milliseconds. */
  readonly moveTimeMs?: number;
  /** Time left on the mover's clock (game-clock mode). */
  readonly remainingMs?: number;
  /** Increment added after each move (game-clock mode). */
  readonly incrementMs?: number;
  /** Moves until the next time control, if the control has one. */
  readonly movesToGo?: number;
  /** Maximum search depth in plies. */
  readonly depth?: number;
  /** Maximum number of nodes to visit. */
  readonly nodes?: number;
}

/** Progress report emitted by iterative searchers, typically once per completed depth. */
export interface SearchInfo<M> {
  readonly depth: number;
  /** Score from the mover's point of view; see {@link SearchResult.score}. */
  readonly score: number | null;
  readonly nodes: number;
  readonly elapsedMs: number;
  readonly pv: readonly M[];
}

export interface SearchResult<M> {
  /** The move to play. Must be legal in the searched state. */
  readonly move: M;
  /** Number of positions visited. */
  readonly nodes: number;
  /** Principal variation, starting with {@link move}. May be just `[move]`. */
  readonly pv: readonly M[];
  /** Deepest fully searched depth in plies (0 if the searcher does not look ahead). */
  readonly depth: number;
  /**
   * Evaluation from the mover's point of view, or null when the searcher has
   * no opinion. For chess the unit is centipawns, with forced mates encoded
   * as {@link MATE_SCORE} minus the distance to mate in plies (negated when
   * the mover is being mated).
   */
  readonly score: number | null;
}

/** Score magnitude that means "forced win"; see {@link SearchResult.score}. */
export const MATE_SCORE = 100_000;

/** Scores at least this large in magnitude are forced mates. */
export const MATE_THRESHOLD = MATE_SCORE - 1_000;

export function isMateScore(score: number | null): boolean {
  return score !== null && Math.abs(score) >= MATE_THRESHOLD;
}

/** Plies until mate for a mate score: positive when the mover mates, negative when mated. */
export function mateDistancePlies(score: number): number {
  return score > 0 ? MATE_SCORE - score : -(MATE_SCORE + score);
}

/** Environment handed to a search: a clock it must use and optional hooks. */
export interface SearchContext<M> {
  /** Monotonic milliseconds. Searchers must use this, never Date.now, so tests can fake time. */
  now(): number;
  onInfo?(info: SearchInfo<M>): void;
  /** Polled by long searches; returning true asks the search to stop as soon as it can. */
  shouldStop?(): boolean;
}

/**
 * A bot: given a state and limits, choose a move.
 *
 * Searching is synchronous. In the browser it runs inside a Web Worker; in
 * the CLIs it runs on the main thread.
 */
export interface Searcher<S, M> {
  readonly name: string;
  search(state: S, limits: SearchLimits, context?: SearchContext<M>): SearchResult<M>;
  /** Forget anything carried between moves (hash tables, history). Called before each game. */
  reset?(): void;
}

export interface BotOptions {
  /** Seed for any randomness, so that games are reproducible. */
  readonly seed: number;
}

export type SearcherFactory<S, M> = (options: BotOptions) => Searcher<S, M>;

export const systemContext: SearchContext<never> = {
  now: () => performance.now(),
};

/** The default context: real monotonic time, no hooks. */
export function defaultContext<M>(): SearchContext<M> {
  return systemContext as SearchContext<M>;
}
