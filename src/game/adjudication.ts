import { otherSeat, type Outcome, type Seat } from './game';

export interface AdjudicationConfig {
  /**
   * Adjudicate a win when both players have agreed, for `resignMoves`
   * consecutive moves each, that the same side is ahead by at least this
   * score. Omit to disable.
   */
  readonly resignScore?: number;
  readonly resignMoves?: number;
  /**
   * Adjudicate a draw when both players have reported a score within
   * +/-`drawScore` for `drawMoves` consecutive moves each, once at least
   * `drawAfterPly` plies have been played. Omit `drawScore` to disable.
   */
  readonly drawScore?: number;
  readonly drawMoves?: number;
  readonly drawAfterPly?: number;
}

/**
 * Score-based early termination, as used by engine-testing frameworks to
 * avoid playing out decided games. It trusts the scores the searchers report,
 * so it only makes sense between bots that evaluate honestly; a bot that
 * reports `null` (no opinion) resets every streak and therefore prevents
 * adjudication altogether.
 */
export class Adjudicator {
  /** Consecutive moves on which each seat has seen the game as won for seat 0 / seat 1. */
  private readonly winStreak: [[number, number], [number, number]] = [
    [0, 0],
    [0, 0],
  ];
  private readonly drawStreak: [number, number] = [0, 0];
  private plies = 0;

  constructor(private readonly config: AdjudicationConfig) {}

  /**
   * Record the score `seat` reported for the move it just played (from its
   * own point of view) and return an outcome if the game should end now.
   */
  record(seat: Seat, score: number | null): Outcome | null {
    this.plies += 1;
    const { resignScore, drawScore } = this.config;
    const resignMoves = this.config.resignMoves ?? 3;
    const drawMoves = this.config.drawMoves ?? 8;
    const drawAfterPly = this.config.drawAfterPly ?? 0;

    const streaks = this.winStreak[seat];
    if (score === null || resignScore === undefined) {
      streaks[0] = 0;
      streaks[1] = 0;
    } else {
      const favoured: Seat | null = score >= resignScore ? seat : score <= -resignScore ? otherSeat(seat) : null;
      streaks[0] = favoured === 0 ? streaks[0] + 1 : 0;
      streaks[1] = favoured === 1 ? streaks[1] + 1 : 0;
    }

    if (score !== null && drawScore !== undefined && Math.abs(score) <= drawScore) {
      this.drawStreak[seat] += 1;
    } else {
      this.drawStreak[seat] = 0;
    }

    for (const winner of [0, 1] as const) {
      if (this.winStreak[0][winner] >= resignMoves && this.winStreak[1][winner] >= resignMoves) {
        return { winner, reason: 'adjudication' };
      }
    }
    if (
      drawScore !== undefined &&
      this.plies >= drawAfterPly &&
      this.drawStreak[0] >= drawMoves &&
      this.drawStreak[1] >= drawMoves
    ) {
      return { winner: null, reason: 'adjudication' };
    }
    return null;
  }
}
