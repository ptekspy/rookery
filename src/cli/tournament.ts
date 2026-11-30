import { writeFileSync } from 'node:fs';
import { ParseError } from '../core/errors';
import { parseFen, START_FEN, toFen } from '../core/fen';
import { createChessBots, createChessGame, createChessRules, currentPosition } from '../engine';
import { resolvePositionArg } from '../engine/positions';
import type { AdjudicationConfig } from '../game/adjudication';
import { parseClockSpec } from '../game/clock';
import type { TimeControl } from '../game/match';
import { formatGameLine, formatTournamentSummary } from '../game/report';
import type { SprtConfig } from '../game/sprt';
import { runTournament } from '../game/tournament';
import { formatPgnCollection, recordToPgn } from '../pgn/writer';
import { formatHelp, getFlag, getNumber, getString, parseArgs, parseNumberList, type OptionSpecs, type ParsedArgs } from './args';
import { EXIT_OK, runCli, type CliIo } from './run';

const SPECS: OptionSpecs = {
  a: { kind: 'string', description: 'Bot under test (results are from its point of view)', default: 'main', placeholder: 'BOT' },
  b: { kind: 'string', description: 'Opponent', default: 'greedy', placeholder: 'BOT' },
  games: { kind: 'number', description: 'Number of games; colours alternate', default: 20, placeholder: 'N' },
  movetime: { kind: 'number', description: 'Fixed time per move in milliseconds', placeholder: 'MS' },
  tc: { kind: 'string', description: 'Game clock as minutes+increment seconds, e.g. 1+0.5 or 30s+0.2', placeholder: 'SPEC' },
  depth: { kind: 'number', description: 'Fixed search depth instead of a time limit', placeholder: 'N' },
  nodes: { kind: 'number', description: 'Fixed node budget instead of a time limit', placeholder: 'N' },
  seed: { kind: 'number', description: 'Seed for openings and bot randomness', default: 1, placeholder: 'N' },
  'opening-plies': { kind: 'number', description: 'Random plies played before the bots take over', default: 4, placeholder: 'N' },
  'max-plies': { kind: 'number', description: 'Declare a draw after this many plies', default: 400, placeholder: 'N' },
  position: { kind: 'string', description: 'Start position name or FEN', default: 'startpos', placeholder: 'NAME|FEN' },
  resign: { kind: 'string', description: 'Adjudicate a win: score,moves (e.g. 800,4)', placeholder: 'S,M' },
  draw: { kind: 'string', description: 'Adjudicate a draw: score,moves,after-ply (e.g. 10,10,80)', placeholder: 'S,M,P' },
  sprt: { kind: 'string', description: 'Stop early with an SPRT on elo0,elo1 (alpha = beta = 0.05)', placeholder: 'E0,E1' },
  grace: { kind: 'number', description: 'Allowed overrun of --movetime before a time loss, in ms', default: 50, placeholder: 'MS' },
  pgn: { kind: 'string', description: 'Write all games to this PGN file', placeholder: 'FILE' },
  quiet: { kind: 'boolean', description: 'Print only the final summary' },
  list: { kind: 'boolean', description: 'List the registered bots and exit' },
  help: { kind: 'boolean', description: 'Show this help' },
};

/** Exactly one of --movetime, --tc, --depth, --nodes; defaults to 100 ms per move. */
export function timeControlFromArgs(args: ParsedArgs): TimeControl {
  const moveTimeMs = getNumber(args, 'movetime');
  const tc = getString(args, 'tc');
  const depth = getNumber(args, 'depth');
  const nodes = getNumber(args, 'nodes');
  const given = [moveTimeMs, tc, depth, nodes].filter((value) => value !== undefined).length;
  if (given > 1) throw new ParseError('Use only one of --movetime, --tc, --depth and --nodes');
  if (tc !== undefined) {
    const clock = parseClockSpec(tc);
    if (!clock) throw new ParseError(`Cannot understand time control "${tc}"`);
    return { kind: 'clock', ...clock };
  }
  if (depth !== undefined) {
    if (!Number.isInteger(depth) || depth < 1) throw new ParseError('--depth must be a positive integer');
    return { kind: 'depth', depth };
  }
  if (nodes !== undefined) {
    if (nodes < 1) throw new ParseError('--nodes must be positive');
    return { kind: 'nodes', nodes };
  }
  const ms = moveTimeMs ?? 100;
  if (ms <= 0) throw new ParseError('--movetime must be positive');
  return { kind: 'movetime', moveTimeMs: ms };
}

export function adjudicationFromArgs(args: ParsedArgs): AdjudicationConfig | undefined {
  const resign = getString(args, 'resign');
  const draw = getString(args, 'draw');
  if (resign === undefined && draw === undefined) return undefined;
  let config: AdjudicationConfig = {};
  if (resign !== undefined) {
    const [resignScore, resignMoves] = parseNumberList(resign, 2, 'resign') as [number, number];
    config = { ...config, resignScore, resignMoves };
  }
  if (draw !== undefined) {
    const [drawScore, drawMoves, drawAfterPly] = parseNumberList(draw, 3, 'draw') as [number, number, number];
    config = { ...config, drawScore, drawMoves, drawAfterPly };
  }
  return config;
}

export function sprtFromArgs(args: ParsedArgs): SprtConfig | undefined {
  const text = getString(args, 'sprt');
  if (text === undefined) return undefined;
  const [elo0, elo1] = parseNumberList(text, 2, 'sprt') as [number, number];
  if (elo1 <= elo0) throw new ParseError('--sprt needs elo1 greater than elo0');
  return { elo0, elo1, alpha: 0.05, beta: 0.05 };
}

export function describeTimeControl(control: TimeControl): string {
  switch (control.kind) {
    case 'movetime':
      return `${control.moveTimeMs} ms per move`;
    case 'clock':
      return `${control.initialMs / 1000} s + ${control.incrementMs / 1000} s per move`;
    case 'depth':
      return `depth ${control.depth}`;
    case 'nodes':
      return `${control.nodes} nodes per move`;
  }
}

export function tournamentMain(argv: readonly string[], io: CliIo): number {
  const args = parseArgs(argv, SPECS);
  if (getFlag(args, 'help')) {
    io.out(formatHelp('npm run tournament -- [options]', 'Play a match between two registered bots.', SPECS));
    return EXIT_OK;
  }
  const rules = createChessRules();
  const registry = createChessBots(rules);
  if (getFlag(args, 'list')) {
    for (const bot of registry.describe()) io.out(`${bot.name.padEnd(12)} ${bot.description}`);
    return EXIT_OK;
  }

  const startFen = toFen(parseFen(resolvePositionArg(getString(args, 'position') ?? 'startpos')));
  const start = parseFen(startFen);
  const game = createChessGame(rules, start);
  const timeControl = timeControlFromArgs(args);
  const games = getNumber(args, 'games') ?? 20;
  const seed = getNumber(args, 'seed') ?? 1;
  const quiet = getFlag(args, 'quiet');
  const botA = getString(args, 'a') ?? 'main';
  const botB = getString(args, 'b') ?? 'greedy';

  if (!quiet) io.out(`${botA} v ${botB}, ${games} games, ${describeTimeControl(timeControl)}, seed ${seed}`);
  const result = runTournament({
    game,
    registry,
    botA,
    botB,
    games,
    timeControl,
    seed,
    openingPlies: getNumber(args, 'opening-plies'),
    maxPlies: getNumber(args, 'max-plies'),
    adjudication: adjudicationFromArgs(args),
    sprt: sprtFromArgs(args),
    moveTimeGraceMs: getNumber(args, 'grace'),
    onGame: quiet ? undefined : (entry, standing) => io.out(formatGameLine(game, entry, standing)),
  });
  io.out(formatTournamentSummary(game, result));

  const pgnPath = getString(args, 'pgn');
  if (pgnPath !== undefined) {
    const date = new Date();
    const pgnGames = result.games.map((entry) => {
      const first = currentPosition(entry.record.startState);
      return recordToPgn(game, entry.record, {
        event: `${botA} v ${botB}`,
        round: String(entry.index + 1),
        date,
        players: entry.players,
        annotate: true,
        startFen: startFen === START_FEN ? undefined : startFen,
        firstMoveNumber: first.fullmoveNumber,
        secondPlayerStarts: first.turn === 'b',
        extraTags: { TimeControl: describeTimeControl(timeControl) },
      });
    });
    writeFileSync(pgnPath, formatPgnCollection(pgnGames));
    io.out(`Wrote ${pgnGames.length} games to ${pgnPath}`);
  }
  return EXIT_OK;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exitCode = runCli((io) => tournamentMain(process.argv.slice(2), io));
}
