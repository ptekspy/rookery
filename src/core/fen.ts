import { ParseError } from './errors';
import { FILES, makeSquare, rankOf, squareName, tryParseSquare } from './squares';
import type { CastlingRights, Color, Piece, PieceType, Position } from './types';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const EMPTY_FEN = '8/8/8/8/8/8/8/8 w - - 0 1';

const PIECE_LETTERS = 'pnbrqk';

/** FEN letter for a piece: upper case for White, lower case for Black. */
export function pieceToChar(piece: Piece): string {
  return piece.color === 'w' ? piece.type.toUpperCase() : piece.type;
}

export function pieceFromChar(char: string): Piece | null {
  const lower = char.toLowerCase();
  if (char.length !== 1 || !PIECE_LETTERS.includes(lower)) return null;
  return { color: char === lower ? 'b' : 'w', type: lower as PieceType };
}

function parsePlacement(placement: string): Array<Piece | null> {
  const rows = placement.split('/');
  if (rows.length !== 8) {
    throw new ParseError(`FEN placement must have 8 ranks, found ${rows.length}`);
  }
  const board: Array<Piece | null> = new Array<Piece | null>(64).fill(null);
  rows.forEach((row, rowIndex) => {
    const rank = 7 - rowIndex;
    let file = 0;
    let previousWasDigit = false;
    for (const char of row) {
      if (char >= '1' && char <= '8') {
        if (previousWasDigit) {
          throw new ParseError(`FEN rank ${rank + 1} has two adjacent digits`);
        }
        file += Number(char);
        previousWasDigit = true;
      } else {
        const piece = pieceFromChar(char);
        if (!piece) throw new ParseError(`Unknown piece letter "${char}" in FEN`);
        if (file > 7) throw new ParseError(`FEN rank ${rank + 1} describes more than 8 files`);
        board[makeSquare(file, rank)] = piece;
        file += 1;
        previousWasDigit = false;
      }
    }
    if (file !== 8) {
      throw new ParseError(`FEN rank ${rank + 1} describes ${file} files instead of 8`);
    }
  });
  return board;
}

function parseCastling(field: string): CastlingRights {
  if (field === '-') return { wK: false, wQ: false, bK: false, bQ: false };
  if (!/^K?Q?k?q?$/.test(field) || field.length === 0) {
    throw new ParseError(`Invalid castling field "${field}"`);
  }
  return {
    wK: field.includes('K'),
    wQ: field.includes('Q'),
    bK: field.includes('k'),
    bQ: field.includes('q'),
  };
}

function parseCounter(field: string | undefined, name: string, fallback: number, min: number): number {
  if (field === undefined) return fallback;
  if (!/^\d+$/.test(field)) throw new ParseError(`Invalid ${name} "${field}"`);
  const value = Number(field);
  if (value < min) throw new ParseError(`${name} must be at least ${min}`);
  return value;
}

/**
 * Parse a FEN string. The two move counters are optional (defaulting to 0 and
 * 1) because many published test positions omit them.
 *
 * Only the syntax is checked here. Whether the position is reachable or even
 * playable is a question for {@link validatePosition} and for the engine.
 */
export function parseFen(fen: string): Position {
  const fields = fen.trim().split(/\s+/);
  if (fields.length < 4 || fields.length > 6) {
    throw new ParseError(`FEN must have 4 to 6 fields, found ${fields.length}`);
  }
  const [placement, turnField, castlingField, epField, halfmoveField, fullmoveField] = fields as [
    string,
    string,
    string,
    string,
    string | undefined,
    string | undefined,
  ];
  const board = parsePlacement(placement);
  if (turnField !== 'w' && turnField !== 'b') {
    throw new ParseError(`Side to move must be "w" or "b", found "${turnField}"`);
  }
  const turn: Color = turnField;
  const castling = parseCastling(castlingField);
  let epSquare: number | null = null;
  if (epField !== '-') {
    epSquare = tryParseSquare(epField);
    if (epSquare === null) throw new ParseError(`Invalid en passant square "${epField}"`);
    const expectedRank = turn === 'w' ? 5 : 2;
    if (rankOf(epSquare) !== expectedRank) {
      throw new ParseError(`En passant square ${epField} is impossible with ${turn} to move`);
    }
  }
  return {
    board,
    turn,
    castling,
    epSquare,
    halfmoveClock: parseCounter(halfmoveField, 'halfmove clock', 0, 0),
    fullmoveNumber: parseCounter(fullmoveField, 'fullmove number', 1, 1),
  };
}

/** Like {@link parseFen} but returns null instead of throwing. */
export function tryParseFen(fen: string): Position | null {
  try {
    return parseFen(fen);
  } catch {
    return null;
  }
}

export function placementToString(board: ReadonlyArray<Piece | null>): string {
  const rows: string[] = [];
  for (let rank = 7; rank >= 0; rank--) {
    let row = '';
    let empty = 0;
    for (let file = 0; file < 8; file++) {
      const piece = board[makeSquare(file, rank)] ?? null;
      if (!piece) {
        empty += 1;
        continue;
      }
      if (empty > 0) row += String(empty);
      empty = 0;
      row += pieceToChar(piece);
    }
    if (empty > 0) row += String(empty);
    rows.push(row);
  }
  return rows.join('/');
}

export function castlingToString(castling: CastlingRights): string {
  const text =
    (castling.wK ? 'K' : '') +
    (castling.wQ ? 'Q' : '') +
    (castling.bK ? 'k' : '') +
    (castling.bQ ? 'q' : '');
  return text === '' ? '-' : text;
}

/** Serialise a position as a six-field FEN string. */
export function toFen(position: Position): string {
  return [
    placementToString(position.board),
    position.turn,
    castlingToString(position.castling),
    position.epSquare === null ? '-' : squareName(position.epSquare),
    String(position.halfmoveClock),
    String(position.fullmoveNumber),
  ].join(' ');
}

export function startPosition(): Position {
  return parseFen(START_FEN);
}

/**
 * Structural sanity checks that need no knowledge of how pieces move. Returns
 * a list of human-readable problems; an empty list means the position can be
 * handed to the engine. (Checks such as "the side not to move is in check"
 * need attack detection and therefore belong to the engine.)
 */
export function validatePosition(position: Position): string[] {
  const problems: string[] = [];
  const kings = { w: 0, b: 0 };
  position.board.forEach((piece, square) => {
    if (!piece) return;
    if (piece.type === 'k') kings[piece.color] += 1;
    if (piece.type === 'p' && (rankOf(square) === 0 || rankOf(square) === 7)) {
      problems.push(`Pawn on ${squareName(square)} cannot stand on the first or last rank`);
    }
  });
  if (kings.w !== 1) problems.push(`White must have exactly one king, found ${kings.w}`);
  if (kings.b !== 1) problems.push(`Black must have exactly one king, found ${kings.b}`);

  const at = (name: string): string => {
    const square = tryParseSquare(name);
    const piece = square === null ? null : (position.board[square] ?? null);
    return piece ? pieceToChar(piece) : '';
  };
  const castlingRequirements: Array<[boolean, string, string, string]> = [
    [position.castling.wK, 'K', 'e1', 'h1'],
    [position.castling.wQ, 'Q', 'e1', 'a1'],
    [position.castling.bK, 'k', 'e8', 'h8'],
    [position.castling.bQ, 'q', 'e8', 'a8'],
  ];
  for (const [enabled, flag, kingSquare, rookSquare] of castlingRequirements) {
    if (!enabled) continue;
    const king = flag === flag.toUpperCase() ? 'K' : 'k';
    const rook = king === 'K' ? 'R' : 'r';
    if (at(kingSquare) !== king || at(rookSquare) !== rook) {
      problems.push(`Castling right "${flag}" needs a king on ${kingSquare} and a rook on ${rookSquare}`);
    }
  }

  if (position.epSquare !== null) {
    const file = FILES.charAt(position.epSquare & 7);
    const pawnRank = position.turn === 'w' ? '5' : '4';
    const expected = position.turn === 'w' ? 'p' : 'P';
    if (at(file + pawnRank) !== expected || position.board[position.epSquare]) {
      problems.push(`En passant square ${squareName(position.epSquare)} has no pawn that just advanced`);
    }
  }
  return problems;
}

/** Structural equality of two positions, including counters. */
export function positionsEqual(a: Position, b: Position): boolean {
  return toFen(a) === toFen(b);
}
