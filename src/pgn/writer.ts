import type { Game, ResultToken } from '../game/game';
import { resultToken } from '../game/game';
import type { GameRecord } from '../game/match';
import { isMateScore, mateDistancePlies } from '../game/searcher';

export interface PgnMove {
  /** The move in SAN (or whatever notation the game uses). */
  readonly san: string;
  /** Optional comment printed in braces after the move. */
  readonly comment?: string;
}

export interface PgnGame {
  /** Tag pairs. The seven standard tags are printed first in their fixed order. */
  readonly tags: Readonly<Record<string, string>>;
  readonly moves: readonly PgnMove[];
  readonly result: ResultToken;
  /** Starting position when it is not the standard one; emits SetUp and FEN tags. */
  readonly startFen?: string;
  /** Move number of the first move (taken from the FEN when starting mid-game). */
  readonly firstMoveNumber?: number;
  /** True when the first recorded move is the second player's (Black's). */
  readonly secondPlayerStarts?: boolean;
}

const SEVEN_TAG_ROSTER = ['Event', 'Site', 'Date', 'Round', 'White', 'Black', 'Result'] as const;
const ROSTER_DEFAULTS: Record<(typeof SEVEN_TAG_ROSTER)[number], string> = {
  Event: '?',
  Site: '?',
  Date: '????.??.??',
  Round: '?',
  White: '?',
  Black: '?',
  Result: '*',
};
const LINE_WIDTH = 80;

export function escapeTagValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]+/g, ' ');
}

/** PGN comments cannot contain a closing brace or span lines meaningfully. */
export function sanitiseComment(comment: string): string {
  return comment.replace(/}/g, ')').replace(/\s+/g, ' ').trim();
}

/** "2026.01.31" for a date, in UTC so output does not depend on the machine's zone. */
export function pgnDate(date: Date): string {
  const yyyy = String(date.getUTCFullYear()).padStart(4, '0');
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  return `${yyyy}.${mm}.${dd}`;
}

function formatTags(game: PgnGame): string[] {
  const tags: Record<string, string> = { ...game.tags, Result: game.result };
  if (game.startFen !== undefined) {
    tags.SetUp = '1';
    tags.FEN = game.startFen;
  }
  const lines: string[] = [];
  for (const name of SEVEN_TAG_ROSTER) {
    lines.push(`[${name} "${escapeTagValue(tags[name] ?? ROSTER_DEFAULTS[name])}"]`);
  }
  const roster: readonly string[] = SEVEN_TAG_ROSTER;
  const extra = Object.keys(tags)
    .filter((name) => !roster.includes(name))
    .sort();
  for (const name of extra) {
    if (!/^[A-Za-z0-9_]+$/.test(name)) throw new Error(`Invalid PGN tag name "${name}"`);
    lines.push(`[${name} "${escapeTagValue(tags[name] ?? '')}"]`);
  }
  return lines;
}

/**
 * Movetext tokens: move numbers, moves, comments and the result. A move
 * number is printed before every first-player move, and before a
 * second-player move when it opens the game or follows a comment.
 */
export function movetextTokens(game: PgnGame): string[] {
  const tokens: string[] = [];
  let moveNumber = game.firstMoveNumber ?? 1;
  let secondToMove = game.secondPlayerStarts ?? false;
  let needsNumber = true;
  for (const move of game.moves) {
    if (!secondToMove) tokens.push(`${moveNumber}.`);
    else if (needsNumber) tokens.push(`${moveNumber}...`);
    tokens.push(move.san);
    needsNumber = false;
    const comment = move.comment === undefined ? '' : sanitiseComment(move.comment);
    if (comment !== '') {
      tokens.push(`{${comment}}`);
      needsNumber = true;
    }
    if (secondToMove) moveNumber += 1;
    secondToMove = !secondToMove;
  }
  tokens.push(game.result);
  return tokens;
}

/** Greedy word wrap. Comments are split on spaces like any other text, which PGN allows. */
export function wrapTokens(tokens: readonly string[], width = LINE_WIDTH): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of tokens.flatMap((token) => token.split(' '))) {
    if (line === '') line = word;
    else if (line.length + 1 + word.length <= width) line += ` ${word}`;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line !== '') lines.push(line);
  return lines;
}

/** Render one game in PGN export format, ending with a newline. */
export function formatPgn(game: PgnGame): string {
  return [...formatTags(game), '', ...wrapTokens(movetextTokens(game)), ''].join('\n');
}

/** Several games separated by a blank line, as PGN databases expect. */
export function formatPgnCollection(games: readonly PgnGame[]): string {
  return games.map(formatPgn).join('\n');
}

/** "+0.35", "-1.20", "+M3" or "-M2" for a search score, with the depth and time appended. */
export function formatEvalComment(score: number | null, depth: number, elapsedMs: number): string {
  let text: string;
  if (score === null) text = 'n/a';
  else if (isMateScore(score)) {
    const moves = Math.ceil(Math.abs(mateDistancePlies(score)) / 2);
    text = `${score > 0 ? '+' : '-'}M${moves}`;
  } else {
    text = `${score >= 0 ? '+' : '-'}${(Math.abs(score) / 100).toFixed(2)}`;
  }
  return `${text}/${depth} ${(elapsedMs / 1000).toFixed(2)}s`;
}

export interface RecordPgnOptions {
  readonly event?: string;
  readonly round?: string;
  readonly date?: Date;
  /** Player names indexed by seat. */
  readonly players: readonly [string, string];
  /** Annotate each move with the score, depth and time the searcher reported. */
  readonly annotate?: boolean;
  readonly startFen?: string;
  readonly firstMoveNumber?: number;
  readonly secondPlayerStarts?: boolean;
  readonly extraTags?: Readonly<Record<string, string>>;
}

/** Convert a finished game from the match runner into a PGN game. */
export function recordToPgn<S, M>(game: Game<S, M>, record: GameRecord<S, M>, options: RecordPgnOptions): PgnGame {
  const tags: Record<string, string> = {
    Event: options.event ?? `${game.id} match`,
    Round: options.round ?? '?',
    White: options.players[0],
    Black: options.players[1],
    Termination: record.termination,
    PlyCount: String(record.openingNotation.length + record.moves.length),
    ...options.extraTags,
  };
  if (options.date) tags.Date = pgnDate(options.date);
  if (record.detail !== '') tags.Annotator = 'match runner';

  const moves: PgnMove[] = record.openingNotation.map((san, index) =>
    index === record.openingNotation.length - 1 ? { san, comment: 'end of opening' } : { san },
  );
  for (const move of record.moves) {
    moves.push(
      options.annotate
        ? { san: move.notation, comment: formatEvalComment(move.score, move.depth, move.elapsedMs) }
        : { san: move.notation },
    );
  }
  const last = moves[moves.length - 1];
  if (record.detail !== '' && last) {
    moves[moves.length - 1] = { san: last.san, comment: [last.comment, record.detail].filter(Boolean).join('; ') };
  }
  return {
    tags,
    moves,
    result: resultToken(record.outcome),
    startFen: options.startFen,
    firstMoveNumber: options.firstMoveNumber,
    secondPlayerStarts: options.secondPlayerStarts,
  };
}
