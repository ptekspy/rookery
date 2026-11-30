import type { Color, Position, Square } from '../core/types';
import type { GameSetup } from './settings';
import {
  rootEntry,
  type Banner,
  type BotInfoView,
  type ClockView,
  type DialogId,
  type GameOver,
  type PlayMode,
  type TimelineEntry,
  type UiState,
} from './state';

export type NavigateTarget = 'start' | 'previous' | 'next' | 'end' | number;

export type Action =
  | { readonly type: 'game/started'; readonly setup: GameSetup; readonly position: Position; readonly orientation: Color; readonly check?: boolean }
  | { readonly type: 'game/over'; readonly gameOver: GameOver }
  | { readonly type: 'mode/set'; readonly mode: PlayMode }
  | { readonly type: 'square/selected'; readonly square: Square; readonly targets: readonly Square[] }
  | { readonly type: 'selection/cleared' }
  | { readonly type: 'move/played'; readonly entry: TimelineEntry }
  | { readonly type: 'move/undone'; readonly plies: number }
  | { readonly type: 'promotion/requested'; readonly from: Square; readonly to: Square }
  | { readonly type: 'promotion/cancelled' }
  | { readonly type: 'timeline/navigated'; readonly to: NavigateTarget }
  | { readonly type: 'board/flipped' }
  | { readonly type: 'banner/shown'; readonly banner: Banner }
  | { readonly type: 'banner/dismissed' }
  | { readonly type: 'bot/thinking'; readonly thinking: boolean }
  | { readonly type: 'bot/info'; readonly info: BotInfoView | null }
  | { readonly type: 'clocks/updated'; readonly clocks: ClockView | null }
  | { readonly type: 'dialog/opened'; readonly dialog: DialogId }
  | { readonly type: 'dialog/closed' }
  | { readonly type: 'fen/rejected'; readonly message: string }
  | { readonly type: 'fen/cleared' };

const NO_SELECTION = { selected: null, targets: [] as readonly Square[], pendingPromotion: null } as const;

function clampCursor(state: UiState, index: number): number {
  return Math.min(state.timeline.length - 1, Math.max(0, Math.trunc(index)));
}

function resolveTarget(state: UiState, to: NavigateTarget): number {
  switch (to) {
    case 'start':
      return 0;
    case 'previous':
      return clampCursor(state, state.cursor - 1);
    case 'next':
      return clampCursor(state, state.cursor + 1);
    case 'end':
      return state.timeline.length - 1;
    default:
      return clampCursor(state, to);
  }
}

/** The pure state transition function of the interface. */
export function reduce(state: UiState, action: Action): UiState {
  switch (action.type) {
    case 'game/started':
      return {
        ...state,
        ...NO_SELECTION,
        setup: action.setup,
        timeline: [{ ...rootEntry(action.position), check: action.check ?? false }],
        cursor: 0,
        orientation: action.orientation,
        gameOver: null,
        thinking: false,
        botInfo: null,
        clocks: action.setup.clock
          ? { remainingMs: [action.setup.clock.initialMs, action.setup.clock.initialMs], running: null }
          : null,
        dialog: 'none',
        fenError: null,
      };

    case 'game/over':
      return { ...state, ...NO_SELECTION, gameOver: action.gameOver, thinking: false };

    case 'mode/set':
      return state.mode === action.mode ? state : { ...state, ...NO_SELECTION, mode: action.mode, thinking: false };

    case 'square/selected':
      return { ...state, selected: action.square, targets: action.targets, pendingPromotion: null };

    case 'selection/cleared':
      return state.selected === null && state.pendingPromotion === null ? state : { ...state, ...NO_SELECTION };

    case 'move/played': {
      // Playing from an earlier point of the game discards what came after it.
      const kept = state.timeline.slice(0, state.cursor + 1);
      const timeline = [...kept, action.entry];
      return {
        ...state,
        ...NO_SELECTION,
        timeline,
        cursor: timeline.length - 1,
        gameOver: kept.length === state.timeline.length ? state.gameOver : null,
      };
    }

    case 'move/undone': {
      const length = Math.max(1, state.timeline.length - Math.max(0, action.plies));
      if (length === state.timeline.length) return state;
      return {
        ...state,
        ...NO_SELECTION,
        timeline: state.timeline.slice(0, length),
        cursor: length - 1,
        gameOver: null,
        thinking: false,
        botInfo: null,
      };
    }

    case 'promotion/requested':
      return { ...state, pendingPromotion: { from: action.from, to: action.to } };

    case 'promotion/cancelled':
      return state.pendingPromotion ? { ...state, ...NO_SELECTION } : state;

    case 'timeline/navigated': {
      const cursor = resolveTarget(state, action.to);
      return cursor === state.cursor ? state : { ...state, ...NO_SELECTION, cursor };
    }

    case 'board/flipped':
      return { ...state, orientation: state.orientation === 'w' ? 'b' : 'w' };

    case 'banner/shown':
      return { ...state, banner: action.banner };

    case 'banner/dismissed':
      return state.banner ? { ...state, banner: null } : state;

    case 'bot/thinking':
      return state.thinking === action.thinking ? state : { ...state, thinking: action.thinking };

    case 'bot/info':
      return { ...state, botInfo: action.info };

    case 'clocks/updated':
      return { ...state, clocks: action.clocks };

    case 'dialog/opened':
      return { ...state, dialog: action.dialog };

    case 'dialog/closed':
      return state.dialog === 'none' ? state : { ...state, dialog: 'none' };

    case 'fen/rejected':
      return { ...state, fenError: action.message };

    case 'fen/cleared':
      return state.fenError === null ? state : { ...state, fenError: null };
  }
}

export type Listener<T> = (state: T, previous: T) => void;

/**
 * A minimal observable store. Listeners run synchronously after every
 * dispatch that produced a new state object; dispatching from inside a
 * listener is allowed and is processed after the current notification.
 */
export class Store<T, A> {
  private current: T;
  private readonly listeners = new Set<Listener<T>>();
  private queue: A[] = [];
  private dispatching = false;

  constructor(
    initial: T,
    private readonly reducer: (state: T, action: A) => T,
  ) {
    this.current = initial;
  }

  get state(): T {
    return this.current;
  }

  dispatch(action: A): void {
    this.queue.push(action);
    if (this.dispatching) return;
    this.dispatching = true;
    try {
      while (this.queue.length > 0) {
        const next = this.queue.shift() as A;
        const previous = this.current;
        this.current = this.reducer(previous, next);
        if (this.current !== previous) {
          for (const listener of [...this.listeners]) listener(this.current, previous);
        }
      }
    } finally {
      this.dispatching = false;
      this.queue = [];
    }
  }

  /** Register a listener and return a function that removes it. */
  subscribe(listener: Listener<T>): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export type UiStore = Store<UiState, Action>;

export function createUiStore(initial: UiState): UiStore {
  return new Store(initial, reduce);
}
