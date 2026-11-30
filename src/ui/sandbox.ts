import { rankOf, squareName } from '../core/squares';
import { NO_CASTLING, type Move, type Piece, type Position, type PromotionPiece, type Square } from '../core/types';

/**
 * Sandbox mode: what the board does while there is no engine.
 *
 * Nothing in this file knows how chess pieces move. A sandbox move lifts
 * whatever stands on one square and puts it down on another, replacing what
 * was there. It exists so the interface can be exercised (dragging, the move
 * list, the promotion picker, the captured tray, clocks) before any rules
 * are written, and it must not grow into a rules implementation: legality
 * belongs to `src/engine`.
 */

export type SandboxRefusal = 'empty-source' | 'same-square' | 'king-target';

/** Why a free move is refused, or null if it can be made. Only obvious nonsense is refused. */
export function sandboxRefusal(position: Position, from: Square, to: Square): SandboxRefusal | null {
  if (!position.board[from]) return 'empty-source';
  if (from === to) return 'same-square';
  // Removing a king would leave a board that cannot even be exported as a usable FEN.
  if (position.board[to]?.type === 'k') return 'king-target';
  return null;
}

/** A pawn dropped on the far rank brings up the promotion picker, as it would in a real game. */
export function sandboxNeedsPromotion(position: Position, from: Square, to: Square): boolean {
  const piece = position.board[from];
  if (!piece || piece.type !== 'p') return false;
  return rankOf(to) === (piece.color === 'w' ? 7 : 0);
}

/**
 * Relocate a piece. The side to move becomes the other colour from the piece
 * that moved, the move counters advance, and castling rights and the en
 * passant square are cleared because the sandbox cannot vouch for them.
 */
export function sandboxMove(position: Position, from: Square, to: Square, promotion?: PromotionPiece): Position {
  const piece = position.board[from];
  if (!piece || sandboxRefusal(position, from, to) !== null) return position;
  const placed: Piece = promotion ? { color: piece.color, type: promotion } : piece;
  const captured = position.board[to] ?? null;
  const board = position.board.slice();
  board[from] = null;
  board[to] = placed;
  return {
    board,
    turn: piece.color === 'w' ? 'b' : 'w',
    castling: NO_CASTLING,
    epSquare: null,
    halfmoveClock: piece.type === 'p' || captured ? 0 : position.halfmoveClock + 1,
    fullmoveNumber: position.fullmoveNumber + (piece.color === 'b' ? 1 : 0),
  };
}

/**
 * Move-list text for a sandbox move in long notation ("Ng1-f3", "e7xd8=Q").
 * Long notation needs no legality information, unlike SAN.
 */
export function sandboxLabel(position: Position, move: Move): string {
  const piece = position.board[move.from];
  const letter = !piece || piece.type === 'p' ? '' : piece.type.toUpperCase();
  const separator = position.board[move.to] ? 'x' : '-';
  const promotion = move.promotion ? `=${move.promotion.toUpperCase()}` : '';
  return `${letter}${squareName(move.from)}${separator}${squareName(move.to)}${promotion}`;
}
