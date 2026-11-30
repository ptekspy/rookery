import { expectedScore, type Tally } from './elo';

export interface SprtConfig {
  /** Elo difference of the null hypothesis ("no better than this"). */
  readonly elo0: number;
  /** Elo difference of the alternative hypothesis ("at least this much better"). */
  readonly elo1: number;
  /** Probability of accepting H1 when H0 is true. */
  readonly alpha: number;
  /** Probability of accepting H0 when H1 is true. */
  readonly beta: number;
}

export type SprtDecision = 'accept-h0' | 'accept-h1' | 'continue';

export interface SprtStatus {
  readonly llr: number;
  readonly lowerBound: number;
  readonly upperBound: number;
  readonly decision: SprtDecision;
}

export const DEFAULT_SPRT: SprtConfig = { elo0: 0, elo1: 10, alpha: 0.05, beta: 0.05 };

/**
 * Sequential probability ratio test on a running match score, using the
 * usual normal approximation of the log-likelihood ratio:
 *
 *   LLR = n * (s1 - s0) * (2 * mean - s0 - s1) / (2 * variance)
 *
 * where s0 and s1 are the expected scores under the two hypotheses and the
 * mean and variance are those of the observed per-game scores. A run of
 * identical results has zero variance, in which case the test waits for
 * more data.
 */
export function sprt(tally: Tally, config: SprtConfig = DEFAULT_SPRT): SprtStatus {
  const lowerBound = Math.log(config.beta / (1 - config.alpha));
  const upperBound = Math.log((1 - config.beta) / config.alpha);
  const games = tally.wins + tally.draws + tally.losses;
  let llr = 0;
  if (games > 0) {
    const mean = (tally.wins + tally.draws / 2) / games;
    const variance =
      (tally.wins * (1 - mean) ** 2 + tally.draws * (0.5 - mean) ** 2 + tally.losses * mean ** 2) / games;
    if (variance > 0) {
      const s0 = expectedScore(config.elo0);
      const s1 = expectedScore(config.elo1);
      llr = (games * (s1 - s0) * (2 * mean - s0 - s1)) / (2 * variance);
    }
  }
  let decision: SprtDecision = 'continue';
  if (llr >= upperBound) decision = 'accept-h1';
  else if (llr <= lowerBound) decision = 'accept-h0';
  return { llr, lowerBound, upperBound, decision };
}

export function formatSprt(status: SprtStatus): string {
  const verdict =
    status.decision === 'accept-h1'
      ? 'H1 accepted'
      : status.decision === 'accept-h0'
        ? 'H0 accepted'
        : 'inconclusive';
  return `LLR ${status.llr.toFixed(2)} (${status.lowerBound.toFixed(2)}, ${status.upperBound.toFixed(2)}) ${verdict}`;
}
