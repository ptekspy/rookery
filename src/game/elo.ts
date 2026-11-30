export interface Tally {
  readonly wins: number;
  readonly draws: number;
  readonly losses: number;
}

export interface EloEstimate {
  readonly games: number;
  /** Points scored divided by games played, in [0, 1]. */
  readonly score: number;
  /** Elo difference implied by the score. +/-Infinity for a 100% or 0% score. */
  readonly elo: number;
  /** Bounds of the confidence interval, in Elo. */
  readonly low: number;
  readonly high: number;
  /** Confidence level of [low, high], e.g. 0.95. */
  readonly confidence: number;
  /** Likelihood of superiority: probability that the first player is the stronger one. */
  readonly los: number;
  readonly drawRatio: number;
}

/** Expected score of a player rated `elo` points above the opponent (logistic model). */
export function expectedScore(elo: number): number {
  return 1 / (1 + Math.pow(10, -elo / 400));
}

/** Inverse of {@link expectedScore}. */
export function eloFromScore(score: number): number {
  if (score <= 0) return -Infinity;
  if (score >= 1) return Infinity;
  return -400 * Math.log10(1 / score - 1);
}

/** Error function, Abramowitz & Stegun 7.1.26 (absolute error below 1.5e-7). */
export function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const poly =
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  return sign * (1 - poly * Math.exp(-ax * ax));
}

/** Standard normal cumulative distribution function. */
export function normalCdf(x: number): number {
  return 0.5 * (1 + erf(x / Math.SQRT2));
}

/**
 * Two-sided z value for a confidence level, found by bisection on the normal
 * CDF (the function is monotonic and this is never on a hot path).
 */
export function zForConfidence(confidence: number): number {
  if (!(confidence > 0 && confidence < 1)) {
    throw new RangeError(`Confidence must be strictly between 0 and 1, got ${confidence}`);
  }
  const target = 0.5 + confidence / 2;
  let lo = 0;
  let hi = 10;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (normalCdf(mid) < target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Standard error of the mean per-game score for a win/draw/loss tally. */
export function scoreStandardError(tally: Tally): number {
  const games = tally.wins + tally.draws + tally.losses;
  if (games === 0) return 0;
  const mean = (tally.wins + tally.draws / 2) / games;
  const variance =
    (tally.wins * (1 - mean) ** 2 + tally.draws * (0.5 - mean) ** 2 + tally.losses * mean ** 2) / games;
  return Math.sqrt(variance / games);
}

/**
 * Estimate the Elo difference between two players from a match result, with a
 * confidence interval obtained by pushing the interval on the mean score
 * through the logistic curve. With no games the estimate is 0 with infinite
 * error bars.
 */
export function estimateElo(tally: Tally, confidence = 0.95): EloEstimate {
  const games = tally.wins + tally.draws + tally.losses;
  if (games === 0) {
    return { games, score: 0.5, elo: 0, low: -Infinity, high: Infinity, confidence, los: 0.5, drawRatio: 0 };
  }
  const score = (tally.wins + tally.draws / 2) / games;
  const margin = zForConfidence(confidence) * scoreStandardError(tally);
  const decisive = tally.wins + tally.losses;
  const los = decisive === 0 ? 0.5 : normalCdf((tally.wins - tally.losses) / Math.sqrt(decisive));
  return {
    games,
    score,
    elo: eloFromScore(score),
    low: eloFromScore(score - margin),
    high: eloFromScore(score + margin),
    confidence,
    los,
    drawRatio: tally.draws / games,
  };
}

export function formatEloValue(elo: number): string {
  if (elo === Infinity) return '+inf';
  if (elo === -Infinity) return '-inf';
  return (elo >= 0 ? '+' : '') + elo.toFixed(1);
}

/** "+35.2 [-4.1, +76.9] (95%)" */
export function formatElo(estimate: EloEstimate): string {
  const percent = Math.round(estimate.confidence * 100);
  return `${formatEloValue(estimate.elo)} [${formatEloValue(estimate.low)}, ${formatEloValue(estimate.high)}] (${percent}%)`;
}
