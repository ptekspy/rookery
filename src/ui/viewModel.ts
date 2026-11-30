import { summariseCaptures } from '../core/material';
import { FILES, RANKS, fileOf, isLightSquare, rankOf, squareName } from '../core/squares';
import type { Color, Piece, PieceType, Square } from '../core/types';
import { squaresInDisplayOrder, squareToCell } from './geometry';
import type { Settings } from './settings';
import { shownEntry, type TimelineEntry, type UiState } from './state';

export interface SquareView {
  readonly square: Square;
  readonly name: string;
  readonly piece: Piece | null;
  readonly light: boolean;
  readonly selected: boolean;
  /** A destination of the selected piece. */
  readonly target: boolean;
  /** A destination that holds a piece to capture (drawn as a ring instead of a dot). */
  readonly captureTarget: boolean;
  readonly lastMove: boolean;
  /** The king of the side to move stands here and is in check. */
  readonly check: boolean;
  /** Coordinate labels drawn inside this square, or ''. */
  readonly fileLabel: string;
  readonly rankLabel: string;
}

const PIECE_NAMES: Record<PieceType, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

export function pieceName(piece: Piece): string {
  return `${piece.color === 'w' ? 'white' : 'black'} ${PIECE_NAMES[piece.type]}`;
}

function kingSquare(entry: TimelineEntry): Square | null {
  const { board, turn } = entry.position;
  const index = board.findIndex((piece) => piece?.type === 'k' && piece.color === turn);
  return index < 0 ? null : index;
}

/** Everything the board view needs to draw the 64 squares, in drawing order. */
export function buildBoardView(state: UiState, settings: Settings): SquareView[] {
  const entry = shownEntry(state);
  const targets = settings.showLegalMoves ? new Set(state.targets) : new Set<Square>();
  const lastMove = settings.highlightLastMove ? entry.move : null;
  const checked = entry.check ? kingSquare(entry) : null;

  return squaresInDisplayOrder(state.orientation).map((square) => {
    const piece = entry.position.board[square] ?? null;
    const cell = squareToCell(square, state.orientation);
    const isTarget = targets.has(square);
    return {
      square,
      name: squareName(square),
      piece,
      light: isLightSquare(square),
      selected: state.selected === square,
      target: isTarget && !piece,
      captureTarget: isTarget && piece !== null,
      lastMove: lastMove !== null && (lastMove.from === square || lastMove.to === square),
      check: checked === square,
      fileLabel: settings.showCoordinates && cell.row === 7 ? FILES.charAt(fileOf(square)) : '',
      rankLabel: settings.showCoordinates && cell.col === 0 ? RANKS.charAt(rankOf(square)) : '',
    };
  });
}

export interface MoveCell {
  /** Timeline index to jump to when the cell is clicked. */
  readonly index: number;
  readonly label: string;
  readonly current: boolean;
}

export interface MoveRow {
  readonly number: number;
  readonly white: MoveCell | null;
  readonly black: MoveCell | null;
}

/**
 * The move list as numbered rows. A game that starts with Black to move
 * (from a FEN) gets an empty White cell in its first row.
 */
export function buildMoveRows(state: UiState): MoveRow[] {
  const rows: MoveRow[] = [];
  for (let index = 1; index < state.timeline.length; index++) {
    const entry = state.timeline[index] as TimelineEntry;
    const before = (state.timeline[index - 1] as TimelineEntry).position;
    const cell: MoveCell = { index, label: entry.label, current: index === state.cursor };
    if (before.turn === 'w') {
      rows.push({ number: before.fullmoveNumber, white: cell, black: null });
    } else {
      const last = rows[rows.length - 1];
      if (last && last.black === null && last.number === before.fullmoveNumber) {
        rows[rows.length - 1] = { ...last, black: cell };
      } else {
        rows.push({ number: before.fullmoveNumber, white: null, black: cell });
      }
    }
  }
  return rows;
}

export interface TrayView {
  /** Enemy pieces this colour has captured, strongest first. */
  readonly captured: readonly Piece[];
  /** Material lead in pawns, or 0 when not ahead. */
  readonly lead: number;
}

/** The captured-pieces tray shown beside each player. */
export function buildTray(state: UiState, color: Color): TrayView {
  const summary = summariseCaptures(shownEntry(state).position);
  const enemy: Color = color === 'w' ? 'b' : 'w';
  const signedBalance = color === 'w' ? summary.balance : -summary.balance;
  return {
    captured: summary.missing[enemy].map((type) => ({ color: enemy, type })),
    lead: Math.max(0, signedBalance),
  };
}
