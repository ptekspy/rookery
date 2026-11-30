import { parseFen } from '../core/fen';
import type { Move } from '../core/types';
import type { SearchLimits } from '../game/searcher';
import type { ChessSearcher } from './bots';
import { stateFromPosition } from './chessGame';
import { perft } from './perft';
import { resolvePositionArg } from './positions';
import type { ChessRules } from './rules';

export interface PerftBenchCase {
  readonly name: string;
  readonly fen: string;
  readonly depth: number;
}

export interface BenchLine {
  readonly name: string;
  readonly nodes: number;
  readonly elapsedMs: number;
  readonly nps: number;
  /** Depth reached (search) or requested (perft). */
  readonly depth: number;
}

export interface BenchReport {
  readonly lines: readonly BenchLine[];
  readonly totalNodes: number;
  readonly totalMs: number;
  /** Total nodes divided by total time. */
  readonly nps: number;
}

/** The move-generation benchmark: about nine and a half million nodes over three positions. */
export const DEFAULT_PERFT_BENCH: readonly PerftBenchCase[] = [
  { name: 'startpos', fen: resolvePositionArg('startpos'), depth: 5 },
  { name: 'kiwipete', fen: resolvePositionArg('kiwipete'), depth: 4 },
  { name: 'endgame', fen: resolvePositionArg('endgame'), depth: 5 },
];

/** Positions searched by the search benchmark, covering opening, middlegame and endgame. */
export const DEFAULT_SEARCH_BENCH: ReadonlyArray<{ name: string; fen: string }> = [
  'startpos',
  'kiwipete',
  'symmetric',
  'endgame',
].map((name) => ({ name, fen: resolvePositionArg(name) }));

function summarise(lines: BenchLine[]): BenchReport {
  const totalNodes = lines.reduce((sum, line) => sum + line.nodes, 0);
  const totalMs = lines.reduce((sum, line) => sum + line.elapsedMs, 0);
  return { lines, totalNodes, totalMs, nps: nodesPerSecond(totalNodes, totalMs) };
}

export function nodesPerSecond(nodes: number, elapsedMs: number): number {
  return elapsedMs > 0 ? Math.round((nodes * 1000) / elapsedMs) : 0;
}

/** Time perft over a set of positions using the board's make/unmake. */
export function runPerftBench(
  rules: ChessRules,
  cases: readonly PerftBenchCase[] = DEFAULT_PERFT_BENCH,
  now: () => number = () => performance.now(),
): BenchReport {
  const lines: BenchLine[] = [];
  for (const benchCase of cases) {
    const board = rules.createBoard(parseFen(benchCase.fen));
    const startedAt = now();
    const nodes = perft(board, benchCase.depth);
    const elapsedMs = now() - startedAt;
    lines.push({
      name: benchCase.name,
      nodes,
      elapsedMs,
      nps: nodesPerSecond(nodes, elapsedMs),
      depth: benchCase.depth,
    });
  }
  return summarise(lines);
}

/** Time a searcher over a set of positions with the same limits for each. */
export function runSearchBench(
  searcher: ChessSearcher,
  limits: SearchLimits,
  positions: ReadonlyArray<{ name: string; fen: string }> = DEFAULT_SEARCH_BENCH,
  now: () => number = () => performance.now(),
): BenchReport {
  const lines: BenchLine[] = [];
  for (const entry of positions) {
    searcher.reset?.();
    const state = stateFromPosition(parseFen(entry.fen));
    const startedAt = now();
    const result = searcher.search(state, limits, { now });
    const elapsedMs = now() - startedAt;
    lines.push({
      name: entry.name,
      nodes: result.nodes,
      elapsedMs,
      nps: nodesPerSecond(result.nodes, elapsedMs),
      depth: result.depth,
    });
  }
  return summarise(lines);
}

export function formatBenchReport(title: string, report: BenchReport): string {
  const rows = report.lines.map(
    (line) =>
      `  ${line.name.padEnd(12)} depth ${String(line.depth).padStart(2)}  ${String(line.nodes).padStart(11)} nodes  ` +
      `${line.elapsedMs.toFixed(0).padStart(7)} ms  ${String(line.nps).padStart(10)} nps`,
  );
  const total = `  ${'total'.padEnd(12)}           ${String(report.totalNodes).padStart(11)} nodes  ${report.totalMs
    .toFixed(0)
    .padStart(7)} ms  ${String(report.nps).padStart(10)} nps`;
  return [title, ...rows, total].join('\n');
}

/** Coordinate-notation helper for printing a principal variation. */
export function formatPv(pv: readonly Move[], notate: (move: Move) => string): string {
  return pv.map(notate).join(' ');
}
