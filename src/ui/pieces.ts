import type { Piece, PieceType } from '../core/types';

/**
 * Pieces are drawn with the solid chess glyphs for both colours and tinted
 * with CSS, which gives the two sides the same silhouettes. U+FE0E asks for
 * the text (not emoji) presentation, which matters for the pawn.
 */
const SOLID_GLYPHS: Record<PieceType, string> = {
  k: '♚',
  q: '♛',
  r: '♜',
  b: '♝',
  n: '♞',
  p: '♟',
};

export function pieceGlyph(type: PieceType): string {
  return `${SOLID_GLYPHS[type]}︎`;
}

export function pieceClass(piece: Piece): string {
  return `piece piece-${piece.color === 'w' ? 'white' : 'black'}`;
}

/** A stable key for change detection when re-rendering squares. */
export function pieceKey(piece: Piece | null): string {
  return piece ? piece.color + piece.type : '';
}
