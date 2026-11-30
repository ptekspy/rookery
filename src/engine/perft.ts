import { moveToCoord } from '../core/move';
import type { Position } from '../core/types';
import type { Board, ChessRules } from './rules';

/**
 * Count the leaf nodes of the legal-move tree to `depth` using the board's
 * make/unmake. This is the standard move-generator correctness and speed
 * test: the counts for well-known positions are published and any rule bug
 * shows up as a wrong number.
 */
export function perft(board: Board, depth: number): number {
  if (depth <= 0) return 1;
  const moves = board.legalMoves();
  if (depth === 1) return moves.length;
  let nodes = 0;
  for (const move of moves) {
    board.make(move);
    nodes += perft(board, depth - 1);
    board.unmake();
  }
  return nodes;
}

/**
 * The same count computed with the pure `legalMoves`/`makeMove` functions.
 * Slower, but it exercises the immutable API that the UI uses.
 */
export function perftPure(rules: ChessRules, position: Position, depth: number): number {
  if (depth <= 0) return 1;
  const moves = rules.legalMoves(position);
  if (depth === 1) return moves.length;
  let nodes = 0;
  for (const move of moves) {
    nodes += perftPure(rules, rules.makeMove(position, move), depth - 1);
  }
  return nodes;
}

export interface DivideEntry {
  /** Root move in coordinate notation. */
  readonly move: string;
  readonly nodes: number;
}

/**
 * Perft split by root move, sorted by move text. Comparing this listing with
 * another engine's is the quickest way to locate a move-generation bug.
 */
export function divide(board: Board, depth: number): DivideEntry[] {
  const entries: DivideEntry[] = [];
  if (depth <= 0) return entries;
  for (const move of board.legalMoves()) {
    board.make(move);
    const nodes = perft(board, depth - 1);
    board.unmake();
    entries.push({ move: moveToCoord(move), nodes });
  }
  return entries.sort((a, b) => (a.move < b.move ? -1 : a.move > b.move ? 1 : 0));
}
