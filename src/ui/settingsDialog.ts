import { button, h, type View } from './dom';
import { THEMES, type Settings } from './settings';
import type { UiState } from './state';
import type { UiStore } from './store';

type ToggleKey = 'showCoordinates' | 'showLegalMoves' | 'highlightLastMove' | 'autoQueen' | 'autoFlip';

const TOGGLES: ReadonlyArray<{ key: ToggleKey; label: string; hint: string }> = [
  { key: 'showCoordinates', label: 'Coordinates', hint: 'Show file letters and rank numbers on the board' },
  { key: 'showLegalMoves', label: 'Legal move hints', hint: 'Mark where the selected piece can go' },
  { key: 'highlightLastMove', label: 'Last move', hint: 'Tint the squares of the most recent move' },
  { key: 'autoQueen', label: 'Always promote to queen', hint: 'Skip the promotion picker' },
  { key: 'autoFlip', label: 'Auto-flip', hint: 'Put your pieces at the bottom when you play Black against a bot' },
];

/**
 * Settings dialog. Changes apply immediately through `onChange`, which is
 * also where they are persisted; there is no separate save step.
 */
export function createSettingsDialog(
  store: UiStore,
  getSettings: () => Settings,
  onChange: (settings: Settings) => void,
): View<UiState> {
  const themeInputs = new Map<string, HTMLInputElement>();
  const themeRow = h('div', { class: 'theme-row', attrs: { role: 'radiogroup', 'aria-label': 'Board theme' } });
  for (const theme of THEMES) {
    const input = h('input', { type: 'radio', attrs: { name: 'theme', value: theme.id, id: `theme-${theme.id}` } });
    input.addEventListener('change', () => onChange({ ...getSettings(), theme: theme.id }));
    themeInputs.set(theme.id, input);
    themeRow.append(
      input,
      h('label', { class: 'theme-swatch', attrs: { for: `theme-${theme.id}`, 'data-theme': theme.id } }, [
        h('span', { class: 'swatch-board', attrs: { 'aria-hidden': 'true' } }),
        h('span', { text: theme.label }),
      ]),
    );
  }

  const toggleInputs = new Map<ToggleKey, HTMLInputElement>();
  const toggleList = h('div', { class: 'toggle-list' });
  for (const toggle of TOGGLES) {
    const input = h('input', { type: 'checkbox', attrs: { id: `setting-${toggle.key}` } });
    input.addEventListener('change', () => onChange({ ...getSettings(), [toggle.key]: input.checked }));
    toggleInputs.set(toggle.key, input);
    toggleList.append(
      h('label', { class: 'toggle', attrs: { for: `setting-${toggle.key}` } }, [
        input,
        h('span', { class: 'toggle-text' }, [
          h('span', { class: 'toggle-label', text: toggle.label }),
          h('span', { class: 'toggle-hint', text: toggle.hint }),
        ]),
      ]),
    );
  }

  const dialog = h('dialog', { class: 'dialog', attrs: { 'aria-label': 'Settings' } }, [
    h('div', { class: 'dialog-form' }, [
      h('h2', { class: 'dialog-title', text: 'Settings' }),
      h('h3', { class: 'dialog-subtitle', text: 'Theme' }),
      themeRow,
      h('h3', { class: 'dialog-subtitle', text: 'Board' }),
      toggleList,
      h('div', { class: 'dialog-actions' }, [
        button('Done', 'Close settings', () => store.dispatch({ type: 'dialog/closed' }), 'btn btn-primary'),
      ]),
    ]),
  ]);
  dialog.addEventListener('close', () => {
    if (store.state.dialog === 'settings') store.dispatch({ type: 'dialog/closed' });
  });

  function fill(): void {
    const settings = getSettings();
    for (const [id, input] of themeInputs) input.checked = id === settings.theme;
    for (const [key, input] of toggleInputs) input.checked = settings[key];
  }

  return {
    element: dialog,
    update(state, previous) {
      const open = state.dialog === 'settings';
      if (open && (!previous || previous.dialog !== 'settings')) {
        fill();
        if (!dialog.open) dialog.showModal();
      } else if (!open && dialog.open) {
        dialog.close();
      }
    },
  };
}
