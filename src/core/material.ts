import type { Color, Piece, PieceType, Position } from './types';

export type PieceCounts = Record<PieceType, number>;

/** Conventional piece values in pawns. Used only for the tray's material balance. */
export const DISPLAY_VALUES: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

const INITIAL_COUNTS: PieceCounts = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };
const TRAY_ORDER: readonly PieceType[] = ['q', 'r', 'b', 'n', 'p'];

export function emptyCounts(): PieceCounts {
  return { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };
}

export function countPieces(board: ReadonlyArray<Piece | null>, color: Color): PieceCounts {
  const counts = emptyCounts();
  for (const piece of board) {
    if (piece && piece.color === color) counts[piece.type] += 1;
  }
  return counts;
}

export interface CapturedSummary {
  /** Pieces of each colour that are missing from the board, strongest first. */
  readonly missing: Record<Color, PieceType[]>;
  /** Material balance in pawns from White's point of view. */
  readonly balance: number;
}

/**
 * Work out what has been captured by comparing the board with a full set.
 *
 * Promotions make this inexact (a promoted queen is "paid for" by a missing
 * pawn), which is the usual convention for a captured-pieces tray: extra
 * pieces beyond the initial count cancel missing pawns first.
 */
export function summariseCaptures(position: Position): CapturedSummary {
  const missing: Record<Color, PieceType[]> = { w: [], b: [] };
  let balance = 0;
  for (const color of ['w', 'b'] as const) {
    const counts = countPieces(position.board, color);
    let promotedSurplus = 0;
    for (const type of TRAY_ORDER) {
      if (type === 'p') continue;
      promotedSurplus += Math.max(0, counts[type] - INITIAL_COUNTS[type]);
    }
    for (const type of TRAY_ORDER) {
      let lost = Math.max(0, INITIAL_COUNTS[type] - counts[type]);
      if (type === 'p') lost = Math.max(0, lost - promotedSurplus);
      for (let i = 0; i < lost; i++) missing[color].push(type);
      balance += (color === 'w' ? 1 : -1) * counts[type] * DISPLAY_VALUES[type];
    }
  }
  return { missing, balance };
}
