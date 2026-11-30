import { NotImplementedError } from '../core/errors';
import type { Move } from '../core/types';
import { BotRegistry } from '../game/registry';
import type { BotOptions, SearchContext, SearchLimits, SearchResult, Searcher } from '../game/searcher';
import type { ChessState } from './chessGame';
import type { ChessRules } from './rules';

export type ChessSearcher = Searcher<ChessState, Move>;
export type ChessBotRegistry = BotRegistry<ChessState, Move>;

/** The bots every build of the engine must provide. */
export const REQUIRED_BOTS = ['random', 'greedy', 'main'] as const;
export type RequiredBot = (typeof REQUIRED_BOTS)[number];

/** A registered bot that has not been written yet: searching throws NotImplementedError. */
class UnimplementedSearcher implements ChessSearcher {
  constructor(readonly name: string) {}

  search(_state: ChessState, _limits: SearchLimits, _context?: SearchContext<Move>): SearchResult<Move> {
    throw new NotImplementedError(`bot "${this.name}"`);
  }
}

/**
 * `random`: a uniformly random legal move, drawn from a generator seeded with
 * `options.seed` so that games are reproducible. Reports depth 0, a null
 * score, one node and a principal variation of just the chosen move.
 */
export function createRandomBot(_rules: ChessRules, _options: BotOptions): ChessSearcher {
  return new UnimplementedSearcher('random');
}

/**
 * `greedy`: one-ply material. Plays the move after which the mover's
 * material balance (pawn 100, knight 320, bishop 330, rook 500, queen 900)
 * is highest, taking a checkmate when one is available; ties are broken at
 * random using `options.seed`. It does not look at the opponent's reply.
 * Reports depth 1 and the material balance as its score.
 */
export function createGreedyBot(_rules: ChessRules, _options: BotOptions): ChessSearcher {
  return new UnimplementedSearcher('greedy');
}

/**
 * `main`: the real engine. Any search design is acceptable provided that it
 *  - honours every field of SearchLimits, returning before the hard budget
 *    from `planTime` (src/game/timeManager.ts) runs out;
 *  - reads time only through `context.now()` and polls `context.shouldStop`;
 *  - always returns a legal move, even when stopped during the first ply;
 *  - reports the nodes visited, the completed depth, a principal variation
 *    starting with the returned move, and a score in centipawns from the
 *    mover's point of view with mates encoded as described on
 *    SearchResult.score;
 *  - calls `context.onInfo` after each completed iteration, if provided.
 */
export function createMainBot(_rules: ChessRules, _options: BotOptions): ChessSearcher {
  return new UnimplementedSearcher('main');
}

/**
 * The registry used by the UI worker and the CLIs. To compare a new version
 * of `main` with the previous one, keep a frozen copy of the old searcher
 * and register it here under another name (for example `main-prev`); the
 * tournament runner accepts any registered name.
 */
export function createChessBots(rules: ChessRules): ChessBotRegistry {
  const registry: ChessBotRegistry = new BotRegistry<ChessState, Move>();
  registry.register('random', (options) => createRandomBot(rules, options), 'Uniformly random legal moves');
  registry.register('greedy', (options) => createGreedyBot(rules, options), 'One-ply material grabber');
  registry.register('main', (options) => createMainBot(rules, options), 'The full-strength search');
  return registry;
}
