import { planTime } from '../game/timeManager';
import type { SearchLimits } from '../game/searcher';
import type { RequiredBot } from './bots';

export interface BotLevel {
  readonly level: number;
  readonly label: string;
  /** Registry name of the bot that plays at this level. */
  readonly bot: RequiredBot;
  /** Thinking time per move when the game has no clock, and the cap when it has one. */
  readonly moveTimeMs: number;
  /** Depth cap, used to keep the lowest `main` levels beatable. */
  readonly maxDepth?: number;
}

/**
 * The strength ladder offered by the new-game dialog. The two weakest levels
 * are the reference bots; the rest give `main` progressively more depth and time.
 */
export const BOT_LEVELS: readonly BotLevel[] = [
  { level: 1, label: 'Random mover', bot: 'random', moveTimeMs: 50 },
  { level: 2, label: 'Greedy', bot: 'greedy', moveTimeMs: 50 },
  { level: 3, label: 'Novice', bot: 'main', moveTimeMs: 100, maxDepth: 1 },
  { level: 4, label: 'Casual', bot: 'main', moveTimeMs: 200, maxDepth: 2 },
  { level: 5, label: 'Club', bot: 'main', moveTimeMs: 400, maxDepth: 4 },
  { level: 6, label: 'Strong', bot: 'main', moveTimeMs: 1000 },
  { level: 7, label: 'Expert', bot: 'main', moveTimeMs: 2500 },
  { level: 8, label: 'Maximum', bot: 'main', moveTimeMs: 6000 },
];

export const DEFAULT_LEVEL = 5;
export const MIN_LEVEL = 1;
export const MAX_LEVEL = BOT_LEVELS.length;

export function clampLevel(level: number): number {
  if (!Number.isFinite(level)) return DEFAULT_LEVEL;
  return Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, Math.round(level)));
}

export function getLevel(level: number): BotLevel {
  return BOT_LEVELS[clampLevel(level) - 1] as BotLevel;
}

export interface LevelClock {
  readonly remainingMs: number;
  readonly incrementMs: number;
  /** Plies played so far. */
  readonly ply: number;
}

/**
 * Search limits for a bot playing at `level`. Without a clock the level's
 * move time is used as is. With a clock the bot thinks for the smaller of
 * the level's move time and what the time manager considers affordable, so a
 * strong level cannot lose a blitz game on time.
 */
export function limitsForLevel(level: number, clock?: LevelClock): SearchLimits {
  const config = getLevel(level);
  let moveTimeMs = config.moveTimeMs;
  if (clock) {
    const budget = planTime(
      { remainingMs: clock.remainingMs, incrementMs: clock.incrementMs },
      { ply: clock.ply, overheadMs: 30 },
    );
    moveTimeMs = Math.max(1, Math.min(moveTimeMs, Math.floor(budget.softMs)));
  }
  return config.maxDepth === undefined ? { moveTimeMs } : { moveTimeMs, depth: config.maxDepth };
}
