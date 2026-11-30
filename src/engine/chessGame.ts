import { startPosition } from '../core/fen';
import { movesEqual } from '../core/move';
import type { Move, Position } from '../core/types';
import type { Game, Seat } from '../game/game';
import type { ChessRules } from './rules';

/**
 * The state of a chess game as the generic machinery sees it: the positions
 * reached so far, oldest first. The history is part of the state because the
 * repetition rule depends on it, and because a searcher needs it to avoid (or
 * steer for) repetitions.
 */
export interface ChessState {
  readonly history: readonly Position[];
}

export function currentPosition(state: ChessState): Position {
  const position = state.history[state.history.length - 1];
  if (!position) throw new Error('ChessState has an empty history');
  return position;
}

export function stateFromPosition(position: Position): ChessState {
  return { history: [position] };
}

/**
 * Chess as a generic {@link Game}, so the match runner, tournament runner and
 * worker can drive it. This adapter contains no chess knowledge of its own;
 * everything is delegated to the rules.
 */
export function createChessGame(rules: ChessRules, start: Position = startPosition()): Game<ChessState, Move> {
  return {
    id: 'chess',
    seatNames: ['White', 'Black'],
    initialState: () => stateFromPosition(start),
    toMove: (state): Seat => (currentPosition(state).turn === 'w' ? 0 : 1),
    legalMoves: (state) => rules.legalMoves(currentPosition(state)),
    play: (state, move) => ({
      history: [...state.history, rules.makeMove(currentPosition(state), move)],
    }),
    outcome: (state) => rules.outcome(state.history),
    notate: (state, move) => rules.toSan(currentPosition(state), move),
    sameMove: movesEqual,
  };
}
