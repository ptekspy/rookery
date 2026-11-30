import { ParseError } from './errors';
import type { Square } from './types';

export const FILES = 'abcdefgh';
export const RANKS = '12345678';

export function fileOf(square: Square): number {
  return square & 7;
}

export function rankOf(square: Square): number {
  return square >> 3;
}

export function makeSquare(file: number, rank: number): Square {
  return rank * 8 + file;
}

export function isOnBoard(file: number, rank: number): boolean {
  return file >= 0 && file < 8 && rank >= 0 && rank < 8;
}

export function isSquare(value: number): value is Square {
  return Number.isInteger(value) && value >= 0 && value < 64;
}

/** "e4" for square 28. */
export function squareName(square: Square): string {
  if (!isSquare(square)) throw new RangeError(`Not a square index: ${square}`);
  return FILES.charAt(fileOf(square)) + RANKS.charAt(rankOf(square));
}

/** Square index for a name such as "e4". Throws ParseError on anything else. */
export function parseSquare(name: string): Square {
  const square = tryParseSquare(name);
  if (square === null) throw new ParseError(`Not a square name: "${name}"`);
  return square;
}

export function tryParseSquare(name: string): Square | null {
  if (name.length !== 2) return null;
  const file = FILES.indexOf(name.charAt(0));
  const rank = RANKS.indexOf(name.charAt(1));
  if (file < 0 || rank < 0) return null;
  return makeSquare(file, rank);
}

/** True for the light squares (h1, a8, ...). a1 is dark. */
export function isLightSquare(square: Square): boolean {
  return (fileOf(square) + rankOf(square)) % 2 === 1;
}

/** Chebyshev (king-move) distance between two squares. */
export function squareDistance(a: Square, b: Square): number {
  return Math.max(Math.abs(fileOf(a) - fileOf(b)), Math.abs(rankOf(a) - rankOf(b)));
}

export const ALL_SQUARES: readonly Square[] = Array.from({ length: 64 }, (_, index) => index);
