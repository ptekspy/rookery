import { Rng, deriveSeed } from '../core/rng';
import type { AdjudicationConfig } from './adjudication';
import { estimateElo, type EloEstimate, type Tally } from './elo';
import type { Game, Seat } from './game';
import { playGame, type GameRecord, type Termination, type TimeControl } from './match';
import type { BotRegistry } from './registry';
import { sprt, type SprtConfig, type SprtStatus } from './sprt';

export interface TournamentOptions<S, M> {
  readonly game: Game<S, M>;
  readonly registry: BotRegistry<S, M>;
  /** Registry name of the bot under test. Results are reported from its point of view. */
  readonly botA: string;
  /** Registry name of the opponent. */
  readonly botB: string;
  /** Number of games. Colours alternate, so an even number gives a fair match. */
  readonly games: number;
  readonly timeControl: TimeControl;
  /** Determines the openings and every bot's random stream. */
  readonly seed: number;
  /**
   * Random legal plies played before the bots take over. Games come in
   * pairs that share an opening with colours reversed, so an unbalanced
   * opening does not favour either bot. 0 starts every game from the
   * initial state.
   */
  readonly openingPlies?: number;
  readonly maxPlies?: number;
  readonly adjudication?: AdjudicationConfig;
  readonly moveTimeGraceMs?: number;
  /** Stop early once this sequential test reaches a decision. */
  readonly sprt?: SprtConfig;
  readonly now?: () => number;
  readonly onGame?: (game: TournamentGame<S, M>, standing: Standing) => void;
}

export interface TournamentGame<S, M> {
  readonly index: number;
  /** The seat bot A played in this game. */
  readonly seatOfA: Seat;
  /** Bot names indexed by seat. */
  readonly players: readonly [string, string];
  readonly record: GameRecord<S, M>;
  /** Points scored by bot A: 1, 0.5 or 0. */
  readonly pointsForA: number;
}

export interface Standing extends Tally {
  readonly played: number;
}

export interface TournamentResult<S, M> extends Tally {
  readonly botA: string;
  readonly botB: string;
  readonly games: ReadonlyArray<TournamentGame<S, M>>;
  /** Points scored by bot A. */
  readonly points: number;
  /** points / games played. */
  readonly score: number;
  readonly elo: EloEstimate;
  /** Bot A's results when moving first and when moving second. */
  readonly bySeat: readonly [Tally, Tally];
  readonly terminations: Readonly<Record<Termination, number>>;
  readonly sprt: SprtStatus | null;
  /** True when the SPRT ended the match before all games were played. */
  readonly stoppedEarly: boolean;
}

const OPENING_ATTEMPTS = 20;

/**
 * Choose `plies` random legal moves from the initial state. If the game ends
 * during the opening the line is discarded and another one is drawn; after a
 * few failed attempts the game simply starts from the initial state.
 */
export function randomOpening<S, M>(game: Game<S, M>, plies: number, rng: Rng): M[] {
  if (plies <= 0) return [];
  for (let attempt = 0; attempt < OPENING_ATTEMPTS; attempt++) {
    const line: M[] = [];
    let state = game.initialState();
    let playable = true;
    for (let ply = 0; ply < plies; ply++) {
      const moves = game.legalMoves(state);
      if (moves.length === 0 || game.outcome(state)) {
        playable = false;
        break;
      }
      const move = rng.pick(moves);
      line.push(move);
      state = game.play(state, move);
    }
    if (playable && !game.outcome(state) && game.legalMoves(state).length > 0) return line;
  }
  return [];
}

function addResult(tally: Tally, points: number): Tally {
  return {
    wins: tally.wins + (points === 1 ? 1 : 0),
    draws: tally.draws + (points === 0.5 ? 1 : 0),
    losses: tally.losses + (points === 0 ? 1 : 0),
  };
}

const ZERO: Tally = { wins: 0, draws: 0, losses: 0 };

/**
 * Play a match of `games` games between two registered bots.
 *
 * Bot A takes the first seat in even-numbered games and the second seat in
 * odd-numbered ones. Fresh searchers are created for every game with seeds
 * derived from the tournament seed, so a run is reproducible whenever the
 * bots themselves are deterministic for a given seed and time control.
 */
export function runTournament<S, M>(options: TournamentOptions<S, M>): TournamentResult<S, M> {
  const { game, registry, botA, botB } = options;
  if (!Number.isInteger(options.games) || options.games <= 0) {
    throw new RangeError(`Tournament needs a positive number of games, got ${options.games}`);
  }
  registry.requireAll([botA, botB]);

  const games: Array<TournamentGame<S, M>> = [];
  let total: Tally = ZERO;
  const bySeat: [Tally, Tally] = [ZERO, ZERO];
  const terminations: Record<Termination, number> = {
    normal: 0,
    time: 0,
    'illegal-move': 0,
    error: 0,
    adjudication: 0,
    'max-plies': 0,
  };
  let sprtStatus: SprtStatus | null = null;
  let stoppedEarly = false;

  for (let index = 0; index < options.games; index++) {
    const pair = Math.floor(index / 2);
    const opening = randomOpening(game, options.openingPlies ?? 0, new Rng(deriveSeed(options.seed, pair)));
    const seatOfA: Seat = index % 2 === 0 ? 0 : 1;
    const searcherA = registry.create(botA, { seed: deriveSeed(options.seed, 1_000_000 + 2 * index) });
    const searcherB = registry.create(botB, { seed: deriveSeed(options.seed, 1_000_001 + 2 * index) });

    const record = playGame({
      game,
      players: seatOfA === 0 ? [searcherA, searcherB] : [searcherB, searcherA],
      timeControl: options.timeControl,
      now: options.now,
      openingMoves: opening,
      maxPlies: options.maxPlies,
      adjudication: options.adjudication,
      moveTimeGraceMs: options.moveTimeGraceMs,
    });

    const winner = record.outcome.winner;
    const pointsForA = winner === null ? 0.5 : winner === seatOfA ? 1 : 0;
    total = addResult(total, pointsForA);
    bySeat[seatOfA] = addResult(bySeat[seatOfA], pointsForA);
    terminations[record.termination] += 1;

    const entry: TournamentGame<S, M> = {
      index,
      seatOfA,
      players: seatOfA === 0 ? [botA, botB] : [botB, botA],
      record,
      pointsForA,
    };
    games.push(entry);
    options.onGame?.(entry, { ...total, played: games.length });

    if (options.sprt) {
      sprtStatus = sprt(total, options.sprt);
      // Only stop on a completed colour pair so neither bot has had an extra first move.
      if (sprtStatus.decision !== 'continue' && index % 2 === 1 && index + 1 < options.games) {
        stoppedEarly = true;
        break;
      }
    }
  }

  const points = total.wins + total.draws / 2;
  return {
    botA,
    botB,
    games,
    ...total,
    points,
    score: points / games.length,
    elo: estimateElo(total),
    bySeat,
    terminations,
    sprt: sprtStatus,
    stoppedEarly,
  };
}
