import { ParseError } from '../core/errors';
import { parseFen, toFen } from '../core/fen';
import { createChessRules } from '../engine';
import { nodesPerSecond } from '../engine/bench';
import { divide, perft, perftPure } from '../engine/perft';
import { NAMED_POSITIONS, resolvePositionArg } from '../engine/positions';
import type { ChessRules } from '../engine/rules';
import { formatHelp, getFlag, getNumber, getString, parseArgs, type OptionSpecs } from './args';
import { EXIT_FAILURE, EXIT_OK, runCli, type CliIo } from './run';

const SPECS: OptionSpecs = {
  position: { kind: 'string', description: 'Position name or FEN', default: 'startpos', placeholder: 'NAME|FEN' },
  depth: { kind: 'number', description: 'Depth in plies', default: 4, placeholder: 'N' },
  divide: { kind: 'boolean', description: 'Print the node count below each root move' },
  pure: { kind: 'boolean', description: 'Use the immutable makeMove API instead of make/unmake' },
  expect: { kind: 'number', description: 'Exit with an error unless the count equals N', placeholder: 'N' },
  list: { kind: 'boolean', description: 'List the named positions and exit' },
  help: { kind: 'boolean', description: 'Show this help' },
};

export function perftMain(argv: readonly string[], io: CliIo, rules: ChessRules = createChessRules()): number {
  const args = parseArgs(argv, SPECS);
  if (getFlag(args, 'help')) {
    io.out(formatHelp('npm run perft -- [options]', 'Count legal move paths to a fixed depth.', SPECS));
    return EXIT_OK;
  }
  if (getFlag(args, 'list')) {
    for (const entry of NAMED_POSITIONS) io.out(`${entry.name.padEnd(12)} ${entry.fen}\n${' '.repeat(13)}${entry.description}`);
    return EXIT_OK;
  }
  const depth = getNumber(args, 'depth') ?? 4;
  if (!Number.isInteger(depth) || depth < 0) throw new ParseError('--depth must be a non-negative integer');
  const position = parseFen(resolvePositionArg(getString(args, 'position') ?? 'startpos'));
  io.out(`Position: ${toFen(position)}`);

  const startedAt = performance.now();
  let nodes: number;
  if (getFlag(args, 'divide')) {
    const entries = divide(rules.createBoard(position), depth);
    for (const entry of entries) io.out(`${entry.move}: ${entry.nodes}`);
    nodes = entries.reduce((sum, entry) => sum + entry.nodes, 0);
    if (depth === 0) nodes = 1;
  } else if (getFlag(args, 'pure')) {
    nodes = perftPure(rules, position, depth);
  } else {
    nodes = perft(rules.createBoard(position), depth);
  }
  const elapsedMs = performance.now() - startedAt;
  io.out(`Depth ${depth}: ${nodes} nodes in ${elapsedMs.toFixed(0)} ms (${nodesPerSecond(nodes, elapsedMs)} nps)`);

  const expected = getNumber(args, 'expect');
  if (expected !== undefined && expected !== nodes) {
    io.err(`Mismatch: expected ${expected}, counted ${nodes}`);
    return EXIT_FAILURE;
  }
  return EXIT_OK;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exitCode = runCli((io) => perftMain(process.argv.slice(2), io));
}
