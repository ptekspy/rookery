/** Side colour. White moves first. */
export type Color = 'w' | 'b';

export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

/** The piece types a pawn may promote to. */
export type PromotionPiece = 'q' | 'r' | 'b' | 'n';

export interface Piece {
  readonly color: Color;
  readonly type: PieceType;
}

/**
 * A board square as an index 0..63: a1 = 0, b1 = 1, ... h1 = 7, a2 = 8, ... h8 = 63.
 * File = index % 8 (0 = a), rank = floor(index / 8) (0 = first rank).
 */
export type Square = number;

export interface CastlingRights {
  /** White may still castle king-side. */
  readonly wK: boolean;
  /** White may still castle queen-side. */
  readonly wQ: boolean;
  /** Black may still castle king-side. */
  readonly bK: boolean;
  /** Black may still castle queen-side. */
  readonly bQ: boolean;
}

/**
 * A complete chess position: everything a FEN string carries.
 *
 * Positions are treated as immutable values everywhere outside the engine.
 */
export interface Position {
  /** 64 entries indexed by {@link Square}. */
  readonly board: ReadonlyArray<Piece | null>;
  readonly turn: Color;
  readonly castling: CastlingRights;
  /** The square a pawn may capture onto en passant, or null. */
  readonly epSquare: Square | null;
  /** Half-moves since the last capture or pawn move (fifty-move counter). */
  readonly halfmoveClock: number;
  /** Starts at 1 and increases after each black move. */
  readonly fullmoveNumber: number;
}

/**
 * A move in its smallest unambiguous form. Castling is expressed as the king
 * moving two squares (e1g1, e1c1, e8g8, e8c8); en passant as the capturing
 * pawn's from/to squares.
 */
export interface Move {
  readonly from: Square;
  readonly to: Square;
  readonly promotion?: PromotionPiece;
}

export const COLORS: readonly Color[] = ['w', 'b'];
export const PIECE_TYPES: readonly PieceType[] = ['p', 'n', 'b', 'r', 'q', 'k'];
export const PROMOTION_PIECES: readonly PromotionPiece[] = ['q', 'r', 'b', 'n'];

export function opposite(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

export const NO_CASTLING: CastlingRights = { wK: false, wQ: false, bK: false, bQ: false };
export const ALL_CASTLING: CastlingRights = { wK: true, wQ: true, bK: true, bQ: true };
