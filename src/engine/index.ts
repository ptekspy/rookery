import { UnimplementedChessRules, type ChessRules } from './rules';

export type { Board, ChessEndReason, ChessRules } from './rules';
export { createChessGame, currentPosition, stateFromPosition, type ChessState } from './chessGame';
export { createChessBots, REQUIRED_BOTS, type ChessBotRegistry, type ChessSearcher } from './bots';

/**
 * The single place the rest of the application obtains chess rules from.
 * Swap the placeholder for the real implementation here.
 */
export function createChessRules(): ChessRules {
  return new UnimplementedChessRules();
}
