import { startPosition } from '../core/fen';
import type { Color, Move, Position, Square } from '../core/types';
import type { ResultToken, Seat } from '../game/game';
import { DEFAULT_SETUP, type GameSetup } from './settings';

/** `engine`: the rules are in charge. `sandbox`: no rules; pieces move freely. */
export type PlayMode = 'engine' | 'sandbox';

/** One position in the game's history, with the move that led to it. */
export interface TimelineEntry {
  readonly position: Position;
  /** Null for the starting position. */
  readonly move: Move | null;
  /** Move-list text: SAN in engine mode, long notation in sandbox mode. */
  readonly label: string;
  /** Whether the side to move is in check (always false in sandbox mode). */
  readonly check: boolean;
}

export type BannerKind = 'engine-missing' | 'info' | 'error';

export interface Banner {
  readonly kind: BannerKind;
  readonly title: string;
  readonly text: string;
}

export interface GameOver {
  readonly result: ResultToken;
  readonly reason: string;
}

export interface ClockView {
  readonly remainingMs: readonly [number, number];
  readonly running: Seat | null;
}

export interface BotInfoView {
  readonly bot: string;
  readonly depth: number;
  readonly score: number | null;
  readonly nodes: number;
  readonly elapsedMs: number;
  /** Principal variation in coordinate notation. */
  readonly pv: readonly string[];
}

export type DialogId = 'none' | 'new-game' | 'settings';

export interface UiState {
  readonly mode: PlayMode;
  readonly setup: GameSetup;
  /** Never empty: entry 0 is the starting position. */
  readonly timeline: readonly TimelineEntry[];
  /** Index of the timeline entry on display. */
  readonly cursor: number;
  readonly selected: Square | null;
  /** Destinations of the selected piece (engine mode only). */
  readonly targets: readonly Square[];
  /** A move waiting for the promotion picker. */
  readonly pendingPromotion: { readonly from: Square; readonly to: Square } | null;
  /** The colour at the bottom of the board. */
  readonly orientation: Color;
  readonly gameOver: GameOver | null;
  readonly banner: Banner | null;
  /** A bot search is in progress. */
  readonly thinking: boolean;
  readonly botInfo: BotInfoView | null;
  readonly clocks: ClockView | null;
  readonly dialog: DialogId;
  /** Problem with the last FEN the user tried to load, if any. */
  readonly fenError: string | null;
}

export function rootEntry(position: Position): TimelineEntry {
  return { position, move: null, label: '', check: false };
}

export function initialState(setup: GameSetup = DEFAULT_SETUP, mode: PlayMode = 'engine'): UiState {
  return {
    mode,
    setup,
    timeline: [rootEntry(startPosition())],
    cursor: 0,
    selected: null,
    targets: [],
    pendingPromotion: null,
    orientation: 'w',
    gameOver: null,
    banner: null,
    thinking: false,
    botInfo: null,
    clocks: setup.clock ? { remainingMs: [setup.clock.initialMs, setup.clock.initialMs], running: null } : null,
    dialog: 'none',
    fenError: null,
  };
}

/** The entry on display. */
export function shownEntry(state: UiState): TimelineEntry {
  return state.timeline[state.cursor] as TimelineEntry;
}

/** The latest entry: the actual state of the game. */
export function liveEntry(state: UiState): TimelineEntry {
  return state.timeline[state.timeline.length - 1] as TimelineEntry;
}

export function isAtLiveEnd(state: UiState): boolean {
  return state.cursor === state.timeline.length - 1;
}

export function playerKind(state: UiState, color: Color): 'human' | 'bot' {
  return color === 'w' ? state.setup.white : state.setup.black;
}

/** All positions from the start to the live end, the shape the rules expect for outcome checks. */
export function positionHistory(state: UiState): Position[] {
  return state.timeline.map((entry) => entry.position);
}
