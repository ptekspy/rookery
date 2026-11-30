import { PROMOTION_PIECES } from '../core/types';
import type { GameController } from './controller';
import { clear, h, type View } from './dom';
import { squareToCell } from './geometry';
import { pieceGlyph } from './pieces';
import { shownEntry, type UiState } from './state';

const NAMES = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight' } as const;

/**
 * The promotion picker: a column of four pieces laid over the promotion
 * file, starting on the promotion square. Clicking anywhere else cancels.
 */
export function createPromotionView(controller: GameController): View<UiState> {
  const column = h('div', { class: 'promotion-column', attrs: { role: 'menu', 'aria-label': 'Choose promotion piece' } });
  const overlay = h(
    'div',
    {
      class: 'promotion-overlay',
      on: {
        click: (event) => {
          if (event.target === overlay) controller.cancelPromotion();
        },
      },
    },
    [column],
  );
  overlay.hidden = true;

  return {
    element: overlay,
    update(state, previous) {
      const pending = state.pendingPromotion;
      if (previous && previous.pendingPromotion === pending && previous.orientation === state.orientation) return;
      overlay.hidden = pending === null;
      clear(column);
      if (!pending) return;

      const piece = shownEntry(state).position.board[pending.from];
      const color = piece?.color ?? 'w';
      const cell = squareToCell(pending.to, state.orientation);
      const fromTop = cell.row === 0;
      column.style.left = `${cell.col * 12.5}%`;
      column.style.top = fromTop ? '0' : 'auto';
      column.style.bottom = fromTop ? 'auto' : '0';
      column.classList.toggle('from-bottom', !fromTop);
      for (const type of PROMOTION_PIECES) {
        column.append(
          h('button', {
            class: `promotion-choice piece piece-${color === 'w' ? 'white' : 'black'}`,
            text: pieceGlyph(type),
            type: 'button',
            attrs: { role: 'menuitem', 'aria-label': `Promote to ${NAMES[type]}` },
            on: { click: () => controller.choosePromotion(type) },
          }),
        );
      }
      (column.firstElementChild as HTMLElement | null)?.focus();
    },
  };
}
