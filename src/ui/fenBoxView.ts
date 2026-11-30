import { toFen } from '../core/fen';
import type { GameController } from './controller';
import { button, h, type View } from './dom';
import { shownEntry, type UiState } from './state';
import type { UiStore } from './store';

/**
 * FEN import/export: the field always shows the position on display unless
 * the user is typing in it. "Load" starts a new game from the field's text.
 */
export function createFenBox(store: UiStore, controller: GameController): View<UiState> {
  const input = h('input', {
    class: 'fen-input',
    type: 'text',
    attrs: { spellcheck: 'false', autocomplete: 'off', 'aria-label': 'Position as FEN', id: 'fen-input' },
  });
  const error = h('p', { class: 'fen-error', attrs: { role: 'alert' } });
  const copied = h('span', { class: 'fen-copied', text: 'Copied', attrs: { 'aria-live': 'polite' } });
  copied.hidden = true;
  let dirty = false;

  const load = (): void => {
    if (controller.loadFen(input.value)) {
      dirty = false;
      input.blur();
    }
  };

  const copy = (): void => {
    const text = controller.currentFen();
    const done = (): void => {
      copied.hidden = false;
      window.setTimeout(() => {
        copied.hidden = true;
      }, 1500);
    };
    // The async clipboard API is absent on insecure origins; fall back to selecting the text.
    try {
      navigator.clipboard.writeText(text).then(done, () => input.select());
    } catch {
      input.value = text;
      input.select();
    }
  };

  input.addEventListener('input', () => {
    dirty = true;
    store.dispatch({ type: 'fen/cleared' });
  });
  input.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key === 'Enter') load();
    if (event.key === 'Escape') {
      dirty = false;
      input.value = controller.currentFen();
      store.dispatch({ type: 'fen/cleared' });
      input.blur();
    }
  });

  const element = h('section', { class: 'panel fen-panel' }, [
    h('h2', { class: 'panel-title' }, [h('label', { text: 'Position (FEN)', attrs: { for: 'fen-input' } })]),
    input,
    h('div', { class: 'fen-actions' }, [
      button('Load', 'Start a new game from this FEN', load),
      button('Copy', 'Copy the FEN of the position shown', copy),
      copied,
    ]),
    error,
  ]);

  return {
    element,
    update(state, previous) {
      error.textContent = state.fenError ?? '';
      error.hidden = state.fenError === null;
      input.classList.toggle('is-invalid', state.fenError !== null);
      const positionChanged = !previous || shownEntry(previous) !== shownEntry(state);
      if (positionChanged) dirty = false;
      if (!dirty && document.activeElement !== input) input.value = toFen(shownEntry(state).position);
    },
  };
}
