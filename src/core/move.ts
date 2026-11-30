import { ParseError } from './errors';
import { squareName, tryParseSquare } from './squares';
import { PROMOTION_PIECES, type Move, type PromotionPiece, type Square } from './types';

/**
 * Coordinate notation ("e2e4", "e7e8q"). This is pure text formatting: it
 * says nothing about whether the move is legal.
 */
export function moveToCoord(move: Move): string {
  return squareName(move.from) + squareName(move.to) + (move.promotion ?? '');
}

export function parseCoordMove(text: string): Move {
  const trimmed = text.trim().toLowerCase();
  if (trimmed.length !== 4 && trimmed.length !== 5) {
    throw new ParseError(`Not a coordinate move: "${text}"`);
  }
  const from = tryParseSquare(trimmed.slice(0, 2));
  const to = tryParseSquare(trimmed.slice(2, 4));
  if (from === null || to === null) throw new ParseError(`Not a coordinate move: "${text}"`);
  if (trimmed.length === 4) return { from, to };
  const promotion = trimmed.charAt(4) as PromotionPiece;
  if (!PROMOTION_PIECES.includes(promotion)) {
    throw new ParseError(`Unknown promotion piece in "${text}"`);
  }
  return { from, to, promotion };
}

export function movesEqual(a: Move, b: Move): boolean {
  return a.from === b.from && a.to === b.to && (a.promotion ?? null) === (b.promotion ?? null);
}

export function makeMove(from: Square, to: Square, promotion?: PromotionPiece): Move {
  return promotion ? { from, to, promotion } : { from, to };
}

/** Strip any engine-private fields so a move can be stored or posted between threads. */
export function plainMove(move: Move): Move {
  return makeMove(move.from, move.to, move.promotion);
}
