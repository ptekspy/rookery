import { NotImplementedError } from '../core/errors';
import type { Color, Move, Position, Square } from '../core/types';
import type { Outcome } from '../game/game';

/**
 * Why a chess game ended. `Outcome.reason` holds one of these for results
 * produced by the rules; the match runner adds its own ("time", ...).
 */
export type ChessEndReason =
  | 'checkmate'
  | 'stalemate'
  | 'insufficient-material'
  | 'fifty-move'
  | 'threefold-repetition';

/**
 * The rules of chess.
 *
 * Every method is a pure function of its arguments: implementations must not
 * mutate the positions they are given and must return fresh values. Moves use
 * the minimal {@link Move} shape (castling = king moves two squares, en
 * passant = the pawn's from/to). An implementation is free to return objects
 * with extra private fields, as long as they satisfy `Move`.
 *
 * Seats: White is seat 0 and Black is seat 1 wherever an {@link Outcome} is
 * returned.
 */
export interface ChessRules {
  /**
   * Every legal move for the side to move, in any order, with no duplicates.
   * A promotion appears as four moves, one per promotion piece. Moves that
   * would leave the mover's own king attacked are not legal. Castling needs
   * the right to be present, the squares between king and rook to be empty,
   * and the king not to be in check, pass through or land on an attacked
   * square (the rook may be attacked, and so may b1/b8 when castling long).
   * En passant is legal only immediately after the double push, and only if
   * it does not expose the capturer's king, including along the rank that
   * both pawns leave.
   */
  legalMoves(position: Position): Move[];

  /** Whether `move` is legal in `position`. Extra fields on `move` are ignored. */
  isLegal(position: Position, move: Move): boolean;

  /**
   * The position after `move`. Throws IllegalMoveError if the move is not
   * legal. The result must have:
   *  - the turn flipped, and `fullmoveNumber` increased after a black move;
   *  - `halfmoveClock` reset to 0 by a pawn move or capture, else increased;
   *  - castling rights removed when a king or rook moves from, or anything
   *    captures on, the relevant home square;
   *  - `epSquare` set to the skipped square after every double pawn push,
   *    whether or not an enemy pawn can capture there, and null otherwise;
   *  - the rook relocated when castling, the captured pawn removed for en
   *    passant, and the pawn replaced by `move.promotion` on promotion.
   */
  makeMove(position: Position, move: Move): Position;

  /** Whether `square` is attacked by any piece of colour `by` (pins are irrelevant). */
  isSquareAttacked(position: Position, square: Square, by: Color): boolean;

  /** Whether the side to move is in check. */
  isCheck(position: Position): boolean;

  /** In check with no legal move. */
  isCheckmate(position: Position): boolean;

  /** Not in check with no legal move. */
  isStalemate(position: Position): boolean;

  /**
   * Neither side can possibly deliver mate. Exactly these cases count:
   * king v king; king and one minor piece v king; and kings with any number
   * of bishops (on either side) that all stand on squares of one colour.
   * Everything else, including K+N+N v K and K+N v K+N, is sufficient.
   */
  isInsufficientMaterial(position: Position): boolean;

  /** `halfmoveClock >= 100`. Applied automatically; no claim is needed. */
  isFiftyMoveDraw(position: Position): boolean;

  /**
   * Whether the last position in `history` has occurred at least three times
   * in `history`. Two positions are the same when the same side is to move,
   * every square holds the same piece, the castling rights are identical and
   * the same en passant captures are legal (so a recorded en passant square
   * that no pawn can legally capture on does not make a position different).
   * `history` is the sequence of positions of one game, oldest first.
   */
  isThreefoldRepetition(history: readonly Position[]): boolean;

  /**
   * The result of the game whose positions so far are `history`, or null if
   * play continues. The last position is the current one. Precedence when
   * several conditions hold: checkmate, stalemate, insufficient material,
   * fifty-move rule, threefold repetition. Checkmate on the move that
   * reaches 100 half-moves is therefore a win, not a draw.
   */
  outcome(history: readonly Position[]): Outcome | null;

  /**
   * Standard Algebraic Notation for a legal move: piece letter (none for
   * pawns), the minimum disambiguation needed among *legal* moves (file
   * first, then rank, then both), "x" for captures (with the pawn's file),
   * destination, "=Q" style promotion, "O-O"/"O-O-O" for castling, and a
   * "+" or "#" suffix for check or checkmate. No "e.p." marker.
   * Throws IllegalMoveError if the move is not legal.
   */
  toSan(position: Position, move: Move): string;

  /**
   * Parse SAN in `position`. Must accept everything {@link toSan} produces.
   * It should also tolerate missing or wrong check suffixes, "0-0" for
   * castling and annotation glyphs such as "!" and "?". Throws
   * IllegalMoveError when no legal move matches or the text is ambiguous.
   */
  fromSan(position: Position, san: string): Move;

  /** A mutable board set up from `position`, for search and perft. */
  createBoard(position: Position): Board;
}

/**
 * A mutable board with make/unmake, the fast path used by perft and search.
 * It must agree with the pure functions of {@link ChessRules} in every
 * respect.
 */
export interface Board {
  /** Side to move. */
  readonly turn: Color;
  /** Legal moves in the current position (same rules as ChessRules.legalMoves). */
  legalMoves(): Move[];
  /**
   * Play a move. It only has to accept moves obtained from this board's
   * `legalMoves()` in the current position.
   */
  make(move: Move): void;
  /** Take back the most recent move not yet unmade. */
  unmake(): void;
  /** Whether the side to move is in check. */
  inCheck(): boolean;
  /** An immutable snapshot of the current position, counters included. */
  position(): Position;
}

/**
 * Placeholder rules: the starting point of this repository. Every method
 * throws NotImplementedError. Replace this with a real implementation (and
 * return it from `createChessRules` in ./index.ts).
 */
export class UnimplementedChessRules implements ChessRules {
  legalMoves(_position: Position): Move[] {
    throw new NotImplementedError('ChessRules.legalMoves');
  }

  isLegal(_position: Position, _move: Move): boolean {
    throw new NotImplementedError('ChessRules.isLegal');
  }

  makeMove(_position: Position, _move: Move): Position {
    throw new NotImplementedError('ChessRules.makeMove');
  }

  isSquareAttacked(_position: Position, _square: Square, _by: Color): boolean {
    throw new NotImplementedError('ChessRules.isSquareAttacked');
  }

  isCheck(_position: Position): boolean {
    throw new NotImplementedError('ChessRules.isCheck');
  }

  isCheckmate(_position: Position): boolean {
    throw new NotImplementedError('ChessRules.isCheckmate');
  }

  isStalemate(_position: Position): boolean {
    throw new NotImplementedError('ChessRules.isStalemate');
  }

  isInsufficientMaterial(_position: Position): boolean {
    throw new NotImplementedError('ChessRules.isInsufficientMaterial');
  }

  isFiftyMoveDraw(_position: Position): boolean {
    throw new NotImplementedError('ChessRules.isFiftyMoveDraw');
  }

  isThreefoldRepetition(_history: readonly Position[]): boolean {
    throw new NotImplementedError('ChessRules.isThreefoldRepetition');
  }

  outcome(_history: readonly Position[]): Outcome | null {
    throw new NotImplementedError('ChessRules.outcome');
  }

  toSan(_position: Position, _move: Move): string {
    throw new NotImplementedError('ChessRules.toSan');
  }

  fromSan(_position: Position, _san: string): Move {
    throw new NotImplementedError('ChessRules.fromSan');
  }

  createBoard(_position: Position): Board {
    throw new NotImplementedError('ChessRules.createBoard');
  }
}
