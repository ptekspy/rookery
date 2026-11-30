import type { Color } from '../core/types';
import { getLevel } from '../engine/levels';
import { isMateScore, mateDistancePlies } from '../game/searcher';
import type { GameSetup } from './settings';
import type { Banner, GameOver } from './state';

const REASON_TEXT: Record<string, string> = {
  checkmate: 'Checkmate',
  stalemate: 'Stalemate',
  'insufficient-material': 'Insufficient material',
  'fifty-move': 'Fifty-move rule',
  'threefold-repetition': 'Threefold repetition',
  time: 'Time ran out',
};

/** Headline and detail for the game-over banner. */
export function describeGameOver(gameOver: GameOver): { headline: string; detail: string } {
  const reason = REASON_TEXT[gameOver.reason] ?? gameOver.reason;
  if (gameOver.result === '1-0') return { headline: 'White wins', detail: `${reason} · 1–0` };
  if (gameOver.result === '0-1') return { headline: 'Black wins', detail: `${reason} · 0–1` };
  if (gameOver.result === '1/2-1/2') return { headline: 'Draw', detail: `${reason} · ½–½` };
  return { headline: 'Game stopped', detail: reason };
}

/** The banner shown whenever something needed from the engine turned out to be a stub. */
export function engineMissingBanner(feature: string): Banner {
  return {
    kind: 'engine-missing',
    title: 'Engine not implemented',
    text:
      `The chess engine is missing (${feature}). The board is in sandbox mode: ` +
      'pieces can be moved anywhere, no rules are enforced and bots cannot play.',
  };
}

export function playerLabel(setup: GameSetup, color: Color): string {
  const kind = color === 'w' ? setup.white : setup.black;
  if (kind === 'human') return 'Human';
  const level = getLevel(color === 'w' ? setup.whiteLevel : setup.blackLevel);
  return `Bot-${String(level.level).padStart(2, '0')} · ${level.label}`;
}

/** "+0.35", "-1.20", "#3" (mating) or "#-2" (being mated) from a centipawn score. */
export function formatScore(score: number | null): string {
  if (score === null) return '–';
  if (isMateScore(score)) {
    const plies = mateDistancePlies(score);
    const moves = Math.ceil(Math.abs(plies) / 2);
    return plies > 0 ? `#${moves}` : `#-${moves}`;
  }
  return `${score >= 0 ? '+' : '-'}${(Math.abs(score) / 100).toFixed(2)}`;
}

/** Compact node counts: 950, 12.3k, 4.56M. */
export function formatNodes(nodes: number): string {
  if (nodes < 1_000) return String(nodes);
  if (nodes < 1_000_000) return `${(nodes / 1_000).toFixed(1)}k`;
  return `${(nodes / 1_000_000).toFixed(2)}M`;
}
