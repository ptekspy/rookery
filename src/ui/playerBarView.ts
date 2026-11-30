import type { Color } from '../core/types';
import { formatClock } from '../game/clock';
import { clear, h, type View } from './dom';
import { pieceGlyph } from './pieces';
import { liveEntry, type UiState } from './state';
import { playerLabel } from './text';
import { buildTray } from './viewModel';

const LOW_TIME_MS = 20_000;

/**
 * The strip above or below the board for one player: name, captured pieces
 * with the material lead, and the clock. `position` decides which colour it
 * shows: the bottom bar follows the board's orientation.
 */
export function createPlayerBar(position: 'top' | 'bottom'): View<UiState> {
  const marker = h('span', { class: 'turn-marker', attrs: { 'aria-hidden': 'true' } });
  const name = h('span', { class: 'player-name' });
  const tray = h('span', { class: 'tray', attrs: { 'aria-label': 'Captured pieces' } });
  const clock = h('span', { class: 'clock', attrs: { role: 'timer' } });
  const element = h('div', { class: `player-bar player-bar-${position}` }, [
    h('div', { class: 'player-id' }, [marker, name]),
    tray,
    clock,
  ]);

  function colorFor(state: UiState): Color {
    if (position === 'bottom') return state.orientation;
    return state.orientation === 'w' ? 'b' : 'w';
  }

  return {
    element,
    update(state, previous) {
      const color = colorFor(state);
      const seat = color === 'w' ? 0 : 1;
      const toMove = liveEntry(state).position.turn === color && !state.gameOver;
      element.classList.toggle('is-to-move', toMove);
      element.dataset.color = color;

      if (!previous || previous.setup !== state.setup || previous.orientation !== state.orientation) {
        name.textContent = `${color === 'w' ? 'White' : 'Black'} · ${playerLabel(state.setup, color)}`;
      }

      const trayChanged =
        !previous ||
        previous.timeline !== state.timeline ||
        previous.cursor !== state.cursor ||
        previous.orientation !== state.orientation;
      if (trayChanged) {
        const view = buildTray(state, color);
        clear(tray);
        for (const piece of view.captured) {
          tray.append(
            h('span', { class: `tray-piece piece-${piece.color === 'w' ? 'white' : 'black'}`, text: pieceGlyph(piece.type) }),
          );
        }
        if (view.lead > 0) tray.append(h('span', { class: 'tray-lead', text: `+${view.lead}` }));
      }

      const clocks = state.clocks;
      clock.hidden = clocks === null;
      if (clocks) {
        const remaining = clocks.remainingMs[seat];
        clock.textContent = formatClock(remaining);
        clock.classList.toggle('is-running', clocks.running === seat);
        clock.classList.toggle('is-low', remaining < LOW_TIME_MS);
        clock.classList.toggle('is-flagged', remaining <= 0);
      }
    },
  };
}
