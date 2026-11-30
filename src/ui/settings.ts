import { clampLevel, DEFAULT_LEVEL } from '../engine/levels';

export const THEMES = [
  { id: 'walnut', label: 'Walnut' },
  { id: 'slate', label: 'Slate' },
  { id: 'meadow', label: 'Meadow' },
  { id: 'midnight', label: 'Midnight' },
] as const;

export type ThemeId = (typeof THEMES)[number]['id'];

export interface Settings {
  readonly theme: ThemeId;
  readonly showCoordinates: boolean;
  /** Mark the squares the selected piece may move to (needs the engine). */
  readonly showLegalMoves: boolean;
  readonly highlightLastMove: boolean;
  /** Promote to a queen without asking. */
  readonly autoQueen: boolean;
  /** Turn the board automatically so a lone human player sits at the bottom. */
  readonly autoFlip: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'walnut',
  showCoordinates: true,
  showLegalMoves: true,
  highlightLastMove: true,
  autoQueen: false,
  autoFlip: true,
};

export type PlayerKind = 'human' | 'bot';

export interface ClockSetup {
  readonly initialMs: number;
  readonly incrementMs: number;
}

/** What the new-game dialog collects. */
export interface GameSetup {
  readonly white: PlayerKind;
  readonly black: PlayerKind;
  readonly whiteLevel: number;
  readonly blackLevel: number;
  /** Null for an untimed game. */
  readonly clock: ClockSetup | null;
}

export const DEFAULT_SETUP: GameSetup = {
  white: 'human',
  black: 'bot',
  whiteLevel: DEFAULT_LEVEL,
  blackLevel: DEFAULT_LEVEL,
  clock: { initialMs: 5 * 60_000, incrementMs: 3_000 },
};

/** The part of the Web Storage API that is used, so tests can pass a fake. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const SETTINGS_KEY = 'rookery.settings.v1';
const SETUP_KEY = 'rookery.setup.v1';
const MAX_CLOCK_MS = 6 * 60 * 60_000;
const MAX_INCREMENT_MS = 5 * 60_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pickBoolean(source: Record<string, unknown>, key: string, fallback: boolean): boolean {
  const value = source[key];
  return typeof value === 'boolean' ? value : fallback;
}

/** Coerce arbitrary parsed JSON into valid settings, field by field. */
export function sanitiseSettings(raw: unknown): Settings {
  if (!isRecord(raw)) return DEFAULT_SETTINGS;
  const theme = THEMES.find((candidate) => candidate.id === raw.theme)?.id ?? DEFAULT_SETTINGS.theme;
  return {
    theme,
    showCoordinates: pickBoolean(raw, 'showCoordinates', DEFAULT_SETTINGS.showCoordinates),
    showLegalMoves: pickBoolean(raw, 'showLegalMoves', DEFAULT_SETTINGS.showLegalMoves),
    highlightLastMove: pickBoolean(raw, 'highlightLastMove', DEFAULT_SETTINGS.highlightLastMove),
    autoQueen: pickBoolean(raw, 'autoQueen', DEFAULT_SETTINGS.autoQueen),
    autoFlip: pickBoolean(raw, 'autoFlip', DEFAULT_SETTINGS.autoFlip),
  };
}

function sanitisePlayer(value: unknown, fallback: PlayerKind): PlayerKind {
  return value === 'human' || value === 'bot' ? value : fallback;
}

export function sanitiseClock(raw: unknown): ClockSetup | null {
  if (!isRecord(raw)) return null;
  const initialMs = Number(raw.initialMs);
  const incrementMs = Number(raw.incrementMs);
  if (!Number.isFinite(initialMs) || initialMs <= 0) return null;
  return {
    initialMs: Math.min(MAX_CLOCK_MS, Math.round(initialMs)),
    incrementMs: Number.isFinite(incrementMs) ? Math.min(MAX_INCREMENT_MS, Math.max(0, Math.round(incrementMs))) : 0,
  };
}

export function sanitiseSetup(raw: unknown): GameSetup {
  if (!isRecord(raw)) return DEFAULT_SETUP;
  return {
    white: sanitisePlayer(raw.white, DEFAULT_SETUP.white),
    black: sanitisePlayer(raw.black, DEFAULT_SETUP.black),
    whiteLevel: clampLevel(Number(raw.whiteLevel ?? DEFAULT_LEVEL)),
    blackLevel: clampLevel(Number(raw.blackLevel ?? DEFAULT_LEVEL)),
    // An explicit null means "no clock"; anything unreadable falls back to the default clock.
    clock: raw.clock === null ? null : (sanitiseClock(raw.clock) ?? DEFAULT_SETUP.clock),
  };
}

/**
 * Persistence for settings and the last game setup.
 *
 * Storage can be missing (private browsing, sandboxed frames, Node) or throw
 * on any call (quota, security policy). Every access is therefore wrapped:
 * reads fall back to defaults and writes report failure instead of throwing.
 */
export class SettingsStore {
  constructor(private readonly storage: StorageLike | null) {}

  /** The browser's localStorage if it is usable, otherwise a store that keeps nothing. */
  static fromBrowser(): SettingsStore {
    try {
      return new SettingsStore(globalThis.localStorage ?? null);
    } catch {
      return new SettingsStore(null);
    }
  }

  loadSettings(): Settings {
    return sanitiseSettings(this.read(SETTINGS_KEY));
  }

  saveSettings(settings: Settings): boolean {
    return this.write(SETTINGS_KEY, settings);
  }

  loadSetup(): GameSetup {
    return sanitiseSetup(this.read(SETUP_KEY));
  }

  saveSetup(setup: GameSetup): boolean {
    return this.write(SETUP_KEY, setup);
  }

  clear(): void {
    try {
      this.storage?.removeItem(SETTINGS_KEY);
      this.storage?.removeItem(SETUP_KEY);
    } catch {
      // Nothing to do: storage is unavailable, so there is nothing to clear.
    }
  }

  private read(key: string): unknown {
    try {
      const text = this.storage?.getItem(key);
      return text ? (JSON.parse(text) as unknown) : null;
    } catch {
      return null;
    }
  }

  private write(key: string, value: unknown): boolean {
    try {
      if (!this.storage) return false;
      this.storage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }
}
