import type { SearchLimits } from './searcher';

export interface TimeBudget {
  /**
   * Target time for the move. An iterative search should not start another
   * iteration once this much time has passed.
   */
  readonly softMs: number;
  /** Absolute ceiling. The search must return before this much time has passed. */
  readonly hardMs: number;
}

export interface TimePlanOptions {
  /** Plies already played in the game; early moves assume a longer game ahead. */
  readonly ply?: number;
  /** Safety margin subtracted from every budget to cover scheduling and messaging delays. */
  readonly overheadMs?: number;
}

export const UNLIMITED: TimeBudget = { softMs: Infinity, hardMs: Infinity };

const DEFAULT_OVERHEAD_MS = 5;
/** Fraction of a fixed move time after which starting a new iteration is not worth it. */
const MOVETIME_SOFT_FRACTION = 0.55;
/** Never plan to use more than this share of the remaining clock on one move. */
const MAX_CLOCK_SHARE = 0.25;
/** How far the hard limit may stretch past the soft target when a move turns out to be difficult. */
const HARD_STRETCH = 3.5;

/**
 * Estimate how many more moves this side will have to make. Games are assumed
 * to last about 40 moves per side, with a floor so the endgame never plans as
 * if the game were about to end.
 */
export function expectedMovesLeft(ply: number): number {
  const movesPlayed = Math.floor(Math.max(0, ply) / 2);
  return Math.max(16, 40 - movesPlayed);
}

/**
 * Turn search limits into a soft and a hard time budget.
 *
 * - Fixed move time: the hard limit is the move time minus the overhead.
 * - Game clock: an even share of the remaining time plus most of the
 *   increment, capped at a quarter of the clock.
 * - No time limits (depth- or node-limited search): unlimited.
 */
export function planTime(limits: SearchLimits, options: TimePlanOptions = {}): TimeBudget {
  const overhead = options.overheadMs ?? DEFAULT_OVERHEAD_MS;

  if (limits.moveTimeMs !== undefined) {
    const hardMs = Math.max(1, limits.moveTimeMs - overhead);
    return { softMs: Math.max(1, hardMs * MOVETIME_SOFT_FRACTION), hardMs };
  }

  if (limits.remainingMs !== undefined) {
    const usable = Math.max(1, limits.remainingMs - overhead);
    const increment = limits.incrementMs ?? 0;
    const movesLeft =
      limits.movesToGo !== undefined && limits.movesToGo > 0
        ? limits.movesToGo
        : expectedMovesLeft(options.ply ?? 0);
    const share = usable / movesLeft + increment * 0.8;
    const ceiling = Math.max(1, usable * MAX_CLOCK_SHARE);
    const softMs = Math.max(1, Math.min(share, ceiling));
    const hardMs = Math.max(softMs, Math.min(softMs * HARD_STRETCH, ceiling));
    return { softMs, hardMs };
  }

  return UNLIMITED;
}

/**
 * Tracks one search against its budget. `poll` is cheap enough to call at
 * every node: it only reads the clock every `pollInterval` nodes.
 */
export class SearchTimer {
  private readonly startedAt: number;
  private nodesAtLastPoll = 0;
  private expired = false;

  constructor(
    readonly budget: TimeBudget,
    private readonly now: () => number,
    private readonly pollInterval = 1024,
  ) {
    this.startedAt = now();
  }

  elapsedMs(): number {
    return this.now() - this.startedAt;
  }

  /** True once the hard limit has passed. Sticky: once true it stays true. */
  hardExpired(): boolean {
    if (!this.expired && this.elapsedMs() >= this.budget.hardMs) this.expired = true;
    return this.expired;
  }

  /**
   * Node-count-driven check of the hard limit. Reads the clock only when
   * `nodes` has advanced by at least the poll interval since the last read.
   */
  poll(nodes: number): boolean {
    if (this.expired) return true;
    if (nodes - this.nodesAtLastPoll < this.pollInterval) return false;
    this.nodesAtLastPoll = nodes;
    return this.hardExpired();
  }

  softExpired(): boolean {
    return this.elapsedMs() >= this.budget.softMs;
  }

  /**
   * Whether an iterative-deepening search should begin another iteration,
   * given how long the previous one took. The next iteration is assumed to
   * cost `growth` times the last one; it is skipped when it would not fit in
   * the hard limit or when the soft target has already passed.
   */
  canStartIteration(lastIterationMs: number, growth = 3): boolean {
    if (this.hardExpired() || this.softExpired()) return false;
    return this.elapsedMs() + lastIterationMs * growth <= this.budget.hardMs;
  }
}
