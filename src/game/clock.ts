import { otherSeat, type Seat } from './game';

export interface ClockConfig {
  /** Starting time for each side in milliseconds. */
  readonly initialMs: number;
  /** Time added to a side's clock each time it completes a move. */
  readonly incrementMs: number;
}

export interface ClockSnapshot {
  readonly remainingMs: readonly [number, number];
  /** The seat whose clock is running, or null when stopped or paused. */
  readonly running: Seat | null;
  /** The seat that ran out of time, if any. */
  readonly flagged: Seat | null;
}

/**
 * A two-sided game clock with increment.
 *
 * The clock never reads the system time itself; it is given a `now` function
 * returning monotonic milliseconds, which makes it exact under test and lets
 * the browser and the tournament runner share one implementation.
 */
export class GameClock {
  private readonly remaining: [number, number];
  private running: Seat | null = null;
  private pausedSeat: Seat | null = null;
  private startedAt = 0;
  private flaggedSeat: Seat | null = null;

  constructor(
    readonly config: ClockConfig,
    private readonly now: () => number,
  ) {
    if (!(config.initialMs > 0)) throw new RangeError('Clock initial time must be positive');
    if (config.incrementMs < 0) throw new RangeError('Clock increment cannot be negative');
    this.remaining = [config.initialMs, config.initialMs];
  }

  /** Start (or restart) the clock of `seat`. Any running clock is charged first. */
  start(seat: Seat): void {
    if (this.flaggedSeat !== null) return;
    this.settle();
    if (this.flaggedSeat !== null) return;
    this.pausedSeat = null;
    this.running = seat;
    this.startedAt = this.now();
  }

  /**
   * The running side has completed a move: charge its elapsed time, add the
   * increment and start the opponent's clock. Returns the time the move took.
   * If the mover's flag fell first, no increment is added and nothing starts.
   */
  press(): number {
    const mover = this.running;
    if (mover === null) return 0;
    const elapsed = this.now() - this.startedAt;
    this.settle();
    if (this.flaggedSeat !== null) return elapsed;
    this.remaining[mover] += this.config.incrementMs;
    this.running = otherSeat(mover);
    this.startedAt = this.now();
    return elapsed;
  }

  /** Stop the running clock, remembering whose it was so {@link resume} can restart it. */
  pause(): void {
    if (this.running === null) return;
    const seat = this.running;
    this.settle();
    this.pausedSeat = this.flaggedSeat === null ? seat : null;
  }

  resume(): void {
    if (this.pausedSeat === null || this.flaggedSeat !== null) return;
    this.running = this.pausedSeat;
    this.pausedSeat = null;
    this.startedAt = this.now();
  }

  /** Stop for good (game over). Unlike pause, resume() will not restart anything. */
  stop(): void {
    this.settle();
    this.pausedSeat = null;
  }

  get isPaused(): boolean {
    return this.pausedSeat !== null;
  }

  /** Time left for `seat` right now, never negative. */
  remainingMs(seat: Seat): number {
    let value = this.remaining[seat];
    if (this.running === seat) value -= this.now() - this.startedAt;
    return Math.max(0, value);
  }

  /** The seat whose time has run out, or null. Checks the running clock live. */
  flagged(): Seat | null {
    if (this.flaggedSeat === null && this.running !== null && this.remainingMs(this.running) <= 0) {
      this.settle();
    }
    return this.flaggedSeat;
  }

  snapshot(): ClockSnapshot {
    const flagged = this.flagged();
    return {
      remainingMs: [this.remainingMs(0), this.remainingMs(1)],
      running: this.running,
      flagged,
    };
  }

  /** Overwrite one side's remaining time (used when restoring or adjusting a game). */
  setRemaining(seat: Seat, ms: number): void {
    const wasRunning = this.running;
    this.settle();
    this.remaining[seat] = Math.max(0, ms);
    if (ms > 0 && this.flaggedSeat === seat) this.flaggedSeat = null;
    if (wasRunning !== null && this.flaggedSeat === null) {
      this.running = wasRunning;
      this.startedAt = this.now();
    }
  }

  private settle(): void {
    const seat = this.running;
    if (seat === null) return;
    const elapsed = this.now() - this.startedAt;
    this.remaining[seat] = Math.max(0, this.remaining[seat] - elapsed);
    this.running = null;
    if (this.remaining[seat] <= 0) this.flaggedSeat = seat;
  }
}

/**
 * Format a clock value for display: "h:mm:ss" above an hour, "m:ss" above
 * `tenthsBelowMs`, and "m:ss.t" below it so the last seconds are readable.
 */
export function formatClock(ms: number, tenthsBelowMs = 10_000): string {
  const clamped = Math.max(0, ms);
  if (clamped < tenthsBelowMs) {
    const tenths = Math.floor(clamped / 100);
    const seconds = Math.floor(tenths / 10);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}.${tenths % 10}`;
  }
  // Round up so that a clock showing 0:10 still has at least ten seconds on it.
  const totalSeconds = Math.ceil(clamped / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const ss = String(seconds).padStart(2, '0');
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${ss}`;
  return `${minutes}:${ss}`;
}

/** Parse "5+3" (minutes + increment seconds), "0.5+0" or "300s+2s" style time controls. */
export function parseClockSpec(spec: string): ClockConfig | null {
  const match = /^\s*(\d+(?:\.\d+)?)(s|m)?\s*(?:\+\s*(\d+(?:\.\d+)?)s?)?\s*$/.exec(spec);
  if (!match) return null;
  const base = Number(match[1]);
  const unit = match[2] ?? 'm';
  const increment = match[3] === undefined ? 0 : Number(match[3]);
  const initialMs = Math.round(base * (unit === 'm' ? 60_000 : 1_000));
  if (initialMs <= 0) return null;
  return { initialMs, incrementMs: Math.round(increment * 1000) };
}
