import { fileOf, makeSquare, rankOf } from '../core/squares';
import type { Color, Square } from '../core/types';

export interface Cell {
  /** 0 = leftmost column on screen. */
  readonly col: number;
  /** 0 = top row on screen. */
  readonly row: number;
}

export interface RectLike {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** Where a square is drawn for a given orientation (the colour at the bottom). */
export function squareToCell(square: Square, orientation: Color): Cell {
  const file = fileOf(square);
  const rank = rankOf(square);
  return orientation === 'w' ? { col: file, row: 7 - rank } : { col: 7 - file, row: rank };
}

export function cellToSquare(cell: Cell, orientation: Color): Square {
  return orientation === 'w' ? makeSquare(cell.col, 7 - cell.row) : makeSquare(7 - cell.col, cell.row);
}

/** The square under a client point, or null if the point is outside the board. */
export function squareAtPoint(rect: RectLike, x: number, y: number, orientation: Color): Square | null {
  if (rect.width <= 0 || rect.height <= 0) return null;
  const col = Math.floor(((x - rect.left) / rect.width) * 8);
  const row = Math.floor(((y - rect.top) / rect.height) * 8);
  if (col < 0 || col > 7 || row < 0 || row > 7) return null;
  return cellToSquare({ col, row }, orientation);
}

/** Squares in drawing order: left to right, top to bottom. */
export function squaresInDisplayOrder(orientation: Color): Square[] {
  const squares: Square[] = [];
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) squares.push(cellToSquare({ col, row }, orientation));
  }
  return squares;
}
