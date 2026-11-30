import type { GameController } from './controller';
import { button, clear, h, type View } from './dom';
import type { UiState } from './state';
import { buildMoveRows, type MoveCell } from './viewModel';

/** The scrolling move list and the navigation buttons beneath it. */
export function createMoveListView(controller: GameController): View<UiState> {
  const list = h('ol', { class: 'move-list', attrs: { 'aria-label': 'Moves' } });
  const empty = h('p', { class: 'move-list-empty', text: 'No moves yet.' });
  const first = button('⇤', 'Go to start', () => controller.navigate('start'), 'btn btn-icon');
  const back = button('←', 'Previous move', () => controller.navigate('previous'), 'btn btn-icon');
  const forward = button('→', 'Next move', () => controller.navigate('next'), 'btn btn-icon');
  const last = button('⇥', 'Go to latest move', () => controller.navigate('end'), 'btn btn-icon');
  const undo = button('Undo', 'Take back the last move', () => controller.undo(), 'btn');
  const nav = h('div', { class: 'move-nav' }, [first, back, forward, last, undo]);
  const element = h('section', { class: 'panel move-panel' }, [
    h('h2', { class: 'panel-title', text: 'Moves' }),
    h('div', { class: 'move-scroll' }, [list, empty]),
    nav,
  ]);

  function cell(move: MoveCell | null): HTMLElement {
    if (!move) return h('span', { class: 'move-cell move-cell-empty', text: '…' });
    return h('button', {
      class: `move-cell${move.current ? ' is-current' : ''}`,
      text: move.label,
      type: 'button',
      attrs: move.current ? { 'aria-current': 'true' } : {},
      on: { click: () => controller.navigate(move.index) },
    });
  }

  return {
    element,
    update(state, previous) {
      const atStart = state.cursor === 0;
      const atEnd = state.cursor === state.timeline.length - 1;
      first.disabled = atStart;
      back.disabled = atStart;
      forward.disabled = atEnd;
      last.disabled = atEnd;
      undo.disabled = state.timeline.length <= 1;
      if (previous && previous.timeline === state.timeline && previous.cursor === state.cursor) return;

      const rows = buildMoveRows(state);
      clear(list);
      empty.hidden = rows.length > 0;
      for (const row of rows) {
        list.append(
          h('li', { class: 'move-row' }, [
            h('span', { class: 'move-number', text: `${row.number}.` }),
            cell(row.white),
            row.black ? cell(row.black) : h('span', { class: 'move-cell move-cell-empty' }),
          ]),
        );
      }
      list.querySelector('.is-current')?.scrollIntoView({ block: 'nearest' });
    },
  };
}
