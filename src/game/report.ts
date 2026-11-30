import { formatElo, type Tally } from './elo';
import type { Game } from './game';
import type { Termination } from './match';
import { formatSprt } from './sprt';
import type { Standing, TournamentGame, TournamentResult } from './tournament';

function tallyText(tally: Tally): string {
  return `+${tally.wins} =${tally.draws} -${tally.losses}`;
}

function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

/** One progress line per finished game, e.g. for printing while a match runs. */
export function formatGameLine<S, M>(game: Game<S, M>, entry: TournamentGame<S, M>, standing: Standing): string {
  const { record } = entry;
  const result =
    record.outcome.winner === null ? '1/2-1/2' : record.outcome.winner === 0 ? '1-0' : '0-1';
  const number = String(entry.index + 1).padStart(4, ' ');
  const pairing = `${entry.players[0]} (${game.seatNames[0]}) v ${entry.players[1]} (${game.seatNames[1]})`;
  const plies = record.openingNotation.length + record.moves.length;
  return `${number}  ${pairing}  ${result}  ${record.outcome.reason}, ${plies} plies  [${tallyText(standing)}]`;
}

/** The end-of-match summary: W/D/L, score, Elo difference with error bars. */
export function formatTournamentSummary<S, M>(game: Game<S, M>, result: TournamentResult<S, M>): string {
  const played = result.games.length;
  const lines: string[] = [];
  lines.push(`${result.botA} v ${result.botB}: ${played} game${played === 1 ? '' : 's'}`);
  lines.push(`  Wins ${result.wins}  Draws ${result.draws}  Losses ${result.losses}  (${tallyText(result)})`);
  lines.push(`  Score ${result.points}/${played} = ${percent(result.score)}`);
  lines.push(`  Elo difference ${formatElo(result.elo)}`);
  lines.push(`  LOS ${percent(result.elo.los)}  Draw ratio ${percent(result.elo.drawRatio)}`);
  lines.push(`  As ${game.seatNames[0]}: ${tallyText(result.bySeat[0])}   As ${game.seatNames[1]}: ${tallyText(result.bySeat[1])}`);
  const abnormal = (Object.entries(result.terminations) as Array<[Termination, number]>)
    .filter(([kind, count]) => kind !== 'normal' && count > 0)
    .map(([kind, count]) => `${kind} ${count}`);
  if (abnormal.length > 0) lines.push(`  Terminations other than normal: ${abnormal.join(', ')}`);
  if (result.sprt) {
    lines.push(`  SPRT ${formatSprt(result.sprt)}${result.stoppedEarly ? ' (stopped early)' : ''}`);
  }
  return lines.join('\n');
}
