import { BOT_LEVELS, clampLevel } from '../engine/levels';
import type { Color } from '../core/types';
import { button, h, type View } from './dom';
import type { ClockSetup, GameSetup, PlayerKind } from './settings';
import type { UiState } from './state';
import type { UiStore } from './store';

interface ClockPreset {
  readonly id: string;
  readonly label: string;
  readonly clock: ClockSetup | null;
}

export const CLOCK_PRESETS: readonly ClockPreset[] = [
  { id: 'none', label: 'No clock', clock: null },
  { id: '1+0', label: '1 min', clock: { initialMs: 60_000, incrementMs: 0 } },
  { id: '3+2', label: '3 min + 2 s', clock: { initialMs: 180_000, incrementMs: 2_000 } },
  { id: '5+3', label: '5 min + 3 s', clock: { initialMs: 300_000, incrementMs: 3_000 } },
  { id: '10+5', label: '10 min + 5 s', clock: { initialMs: 600_000, incrementMs: 5_000 } },
  { id: '30+20', label: '30 min + 20 s', clock: { initialMs: 1_800_000, incrementMs: 20_000 } },
];

/** The preset matching a clock setup, or 'custom'. */
export function presetIdFor(clock: ClockSetup | null): string {
  const match = CLOCK_PRESETS.find((preset) =>
    preset.clock === null
      ? clock === null
      : clock !== null && preset.clock.initialMs === clock.initialMs && preset.clock.incrementMs === clock.incrementMs,
  );
  return match ? match.id : 'custom';
}

/** Build a clock from the custom fields (minutes, increment seconds); null if unusable. */
export function customClock(minutesText: string, incrementText: string): ClockSetup | null {
  const minutes = Number(minutesText);
  const increment = incrementText.trim() === '' ? 0 : Number(incrementText);
  if (!Number.isFinite(minutes) || minutes <= 0 || !Number.isFinite(increment) || increment < 0) return null;
  return { initialMs: Math.round(minutes * 60_000), incrementMs: Math.round(increment * 1000) };
}

interface SideControls {
  readonly fieldset: HTMLFieldSetElement;
  readonly human: HTMLInputElement;
  readonly bot: HTMLInputElement;
  readonly level: HTMLSelectElement;
}

function sideControls(color: Color): SideControls {
  const name = `player-${color}`;
  const radio = (value: PlayerKind): HTMLInputElement =>
    h('input', { type: 'radio', attrs: { name, value, id: `${name}-${value}` } });
  const human = radio('human');
  const bot = radio('bot');
  const level = h('select', { class: 'select', attrs: { 'aria-label': `${color === 'w' ? 'White' : 'Black'} bot level` } });
  for (const entry of BOT_LEVELS) {
    level.append(h('option', { text: `${entry.level} · ${entry.label}`, attrs: { value: String(entry.level) } }));
  }
  const sync = (): void => {
    level.disabled = !bot.checked;
  };
  human.addEventListener('change', sync);
  bot.addEventListener('change', sync);
  const fieldset = h('fieldset', { class: 'side-field' }, [
    h('legend', { text: color === 'w' ? 'White' : 'Black' }),
    h('div', { class: 'segmented' }, [
      human,
      h('label', { text: 'Human', attrs: { for: `${name}-human` } }),
      bot,
      h('label', { text: 'Bot', attrs: { for: `${name}-bot` } }),
    ]),
    level,
  ]);
  return { fieldset, human, bot, level };
}

/**
 * The new-game dialog: who plays each colour, bot levels and the clock.
 * `onStart` receives the chosen setup; the dialog itself changes nothing.
 */
export function createNewGameDialog(store: UiStore, onStart: (setup: GameSetup) => void): View<UiState> {
  const white = sideControls('w');
  const black = sideControls('b');
  const preset = h('select', { class: 'select', attrs: { id: 'clock-preset' } });
  for (const entry of CLOCK_PRESETS) preset.append(h('option', { text: entry.label, attrs: { value: entry.id } }));
  preset.append(h('option', { text: 'Custom…', attrs: { value: 'custom' } }));
  const minutes = h('input', { class: 'number-input', type: 'number', attrs: { min: '0.5', max: '360', step: '0.5', 'aria-label': 'Minutes per side' } });
  const increment = h('input', { class: 'number-input', type: 'number', attrs: { min: '0', max: '300', step: '1', 'aria-label': 'Increment in seconds' } });
  const custom = h('div', { class: 'custom-clock' }, [minutes, h('span', { text: 'min +' }), increment, h('span', { text: 's' })]);
  const problem = h('p', { class: 'form-error', attrs: { role: 'alert' } });
  preset.addEventListener('change', () => {
    custom.hidden = preset.value !== 'custom';
  });

  function fill(setup: GameSetup): void {
    for (const [controls, kind, level] of [
      [white, setup.white, setup.whiteLevel],
      [black, setup.black, setup.blackLevel],
    ] as const) {
      controls.human.checked = kind === 'human';
      controls.bot.checked = kind === 'bot';
      controls.level.value = String(level);
      controls.level.disabled = kind !== 'bot';
    }
    preset.value = presetIdFor(setup.clock);
    custom.hidden = preset.value !== 'custom';
    minutes.value = String((setup.clock?.initialMs ?? 300_000) / 60_000);
    increment.value = String((setup.clock?.incrementMs ?? 0) / 1000);
    problem.textContent = '';
  }

  function read(): GameSetup | null {
    let clock: ClockSetup | null;
    if (preset.value === 'custom') {
      clock = customClock(minutes.value, increment.value);
      if (!clock) {
        problem.textContent = 'Enter a positive number of minutes and a non-negative increment.';
        return null;
      }
    } else {
      clock = CLOCK_PRESETS.find((entry) => entry.id === preset.value)?.clock ?? null;
    }
    return {
      white: white.bot.checked ? 'bot' : 'human',
      black: black.bot.checked ? 'bot' : 'human',
      whiteLevel: clampLevel(Number(white.level.value)),
      blackLevel: clampLevel(Number(black.level.value)),
      clock,
    };
  }

  const quick = (label: string, kinds: readonly [PlayerKind, PlayerKind]): HTMLButtonElement =>
    button(label, `Preset: ${label}`, () => {
      const current = read() ?? store.state.setup;
      fill({ ...current, white: kinds[0], black: kinds[1] });
    }, 'btn btn-chip');

  const form = h('form', { class: 'dialog-form', attrs: { method: 'dialog' } }, [
    h('h2', { class: 'dialog-title', text: 'New game' }),
    h('div', { class: 'chip-row' }, [
      quick('Human v bot', ['human', 'bot']),
      quick('Bot v human', ['bot', 'human']),
      quick('Bot v bot', ['bot', 'bot']),
      quick('Two humans', ['human', 'human']),
    ]),
    h('div', { class: 'side-grid' }, [white.fieldset, black.fieldset]),
    h('div', { class: 'field' }, [h('label', { text: 'Time control', attrs: { for: 'clock-preset' } }), preset, custom]),
    problem,
    h('div', { class: 'dialog-actions' }, [
      button('Cancel', 'Close without starting a game', () => store.dispatch({ type: 'dialog/closed' })),
      h('button', { class: 'btn btn-primary', text: 'Start game', type: 'submit' }),
    ]),
  ]);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const setup = read();
    if (setup) onStart(setup);
  });

  const dialog = h('dialog', { class: 'dialog', attrs: { 'aria-label': 'New game' } }, [form]);
  dialog.addEventListener('close', () => {
    if (store.state.dialog === 'new-game') store.dispatch({ type: 'dialog/closed' });
  });

  return {
    element: dialog,
    update(state, previous) {
      const open = state.dialog === 'new-game';
      if (open && (!previous || previous.dialog !== 'new-game')) {
        fill(state.setup);
        if (!dialog.open) dialog.showModal();
      } else if (!open && dialog.open) {
        dialog.close();
      }
    },
  };
}
