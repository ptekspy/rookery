import { ParseError } from '../core/errors';
import { createChessBots, createChessRules } from '../engine';
import { DEFAULT_PERFT_BENCH, formatBenchReport, runPerftBench, runSearchBench } from '../engine/bench';
import type { SearchLimits } from '../game/searcher';
import { formatHelp, getFlag, getNumber, getString, parseArgs, type OptionSpecs } from './args';
import { EXIT_FAILURE, EXIT_OK, runCli, type CliIo } from './run';

const SPECS: OptionSpecs = {
  bot: { kind: 'string', description: 'Bot to benchmark', default: 'main', placeholder: 'BOT' },
  movetime: { kind: 'number', description: 'Search time per position in milliseconds', default: 1000, placeholder: 'MS' },
  depth: { kind: 'number', description: 'Search to a fixed depth instead of a fixed time', placeholder: 'N' },
  'perft-only': { kind: 'boolean', description: 'Run only the move-generation benchmark' },
  'search-only': { kind: 'boolean', description: 'Run only the search benchmark' },
  quick: { kind: 'boolean', description: 'Reduce every perft depth by one for a fast smoke run' },
  'min-nps': { kind: 'number', description: 'Fail unless perft reaches this many nodes per second', placeholder: 'N' },
  help: { kind: 'boolean', description: 'Show this help' },
};

export function benchMain(argv: readonly string[], io: CliIo): number {
  const args = parseArgs(argv, SPECS);
  if (getFlag(args, 'help')) {
    io.out(formatHelp('npm run bench -- [options]', 'Measure move generation and search speed in nodes per second.', SPECS));
    return EXIT_OK;
  }
  const perftOnly = getFlag(args, 'perft-only');
  const searchOnly = getFlag(args, 'search-only');
  if (perftOnly && searchOnly) throw new ParseError('Use at most one of --perft-only and --search-only');

  const rules = createChessRules();
  let exitCode = EXIT_OK;

  if (!searchOnly) {
    const cases = getFlag(args, 'quick')
      ? DEFAULT_PERFT_BENCH.map((entry) => ({ ...entry, depth: entry.depth - 1 }))
      : DEFAULT_PERFT_BENCH;
    const report = runPerftBench(rules, cases);
    io.out(formatBenchReport('Perft (move generation with make/unmake)', report));
    const floor = getNumber(args, 'min-nps');
    if (floor !== undefined && report.nps < floor) {
      io.err(`Perft speed ${report.nps} nps is below the required ${floor} nps`);
      exitCode = EXIT_FAILURE;
    }
  }

  if (!perftOnly) {
    const botName = getString(args, 'bot') ?? 'main';
    const depth = getNumber(args, 'depth');
    const limits: SearchLimits = depth !== undefined ? { depth } : { moveTimeMs: getNumber(args, 'movetime') ?? 1000 };
    const searcher = createChessBots(rules).create(botName, { seed: 1 });
    const report = runSearchBench(searcher, limits);
    io.out(formatBenchReport(`Search (${botName})`, report));
  }
  return exitCode;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exitCode = runCli((io) => benchMain(process.argv.slice(2), io));
}
