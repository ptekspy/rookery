import type { Square } from '../core/types';
import type { GameController } from './controller';
import { h, setClasses, type View } from './dom';
import { DragTracker } from './drag';
import { squareAtPoint, squareToCell } from './geometry';
import { pieceClass, pieceGlyph, pieceKey } from './pieces';
import type { Settings } from './settings';
import { shownEntry, type UiState } from './state';
import { buildBoardView, pieceName, type SquareView } from './viewModel';

interface SquareElements {
  readonly root: HTMLDivElement;
  readonly piece: HTMLSpanElement;
  readonly file: HTMLSpanElement;
  readonly rank: HTMLSpanElement;
  pieceKey: string;
}

export interface BoardViewOptions {
  readonly controller: GameController;
  readonly settings: () => Settings;
}

/**
 * The board: 64 persistent square elements that are re-labelled on every
 * update, plus pointer handling for click-to-move and drag-and-drop. All
 * decisions about what a gesture means are delegated to the controller.
 */
export function createBoardView(options: BoardViewOptions): View<UiState> & { refresh(state: UiState): void } {
  const { controller } = options;
  const board = h('div', { class: 'board', attrs: { role: 'grid', 'aria-label': 'Chess board' } });
  const wrapper = h('div', { class: 'board-wrap' }, [board]);
  const squares: SquareElements[] = [];
  for (let index = 0; index < 64; index++) {
    const piece = h('span', { class: 'piece' });
    const file = h('span', { class: 'coord coord-file' });
    const rank = h('span', { class: 'coord coord-rank' });
    const root = h('div', { class: 'square', attrs: { role: 'gridcell', tabindex: '-1' } }, [rank, file, piece]);
    board.append(root);
    squares.push({ root, piece, file, rank, pieceKey: '' });
  }

  let current: UiState | null = null;
  let ghost: HTMLSpanElement | null = null;
  let hovered: HTMLElement | null = null;
  /** True when the pointer went down on a piece that this same press selected. */
  let freshSelection = false;
  const tracker = new DragTracker();

  function renderSquare(elements: SquareElements, view: SquareView): void {
    const { root, piece } = elements;
    root.dataset.square = String(view.square);
    setClasses(root, {
      light: view.light,
      dark: !view.light,
      'is-selected': view.selected,
      'is-target': view.target,
      'is-capture': view.captureTarget,
      'is-last': view.lastMove,
      'is-check': view.check,
    });
    root.setAttribute('aria-label', view.piece ? `${view.name}, ${pieceName(view.piece)}` : view.name);
    const key = pieceKey(view.piece);
    if (key !== elements.pieceKey) {
      elements.pieceKey = key;
      piece.className = view.piece ? pieceClass(view.piece) : 'piece';
      piece.textContent = view.piece ? pieceGlyph(view.piece.type) : '';
    }
    piece.classList.remove('is-dragging');
    elements.file.textContent = view.fileLabel;
    elements.rank.textContent = view.rankLabel;
  }

  function refresh(state: UiState): void {
    current = state;
    const views = buildBoardView(state, options.settings());
    views.forEach((view, index) => renderSquare(squares[index] as SquareElements, view));
    board.classList.toggle('is-sandbox', state.mode === 'sandbox');
    board.classList.toggle('is-thinking', state.thinking);
    if (tracker.dragging && tracker.source !== null) markDragSource(tracker.source, state);
  }

  function elementFor(square: Square, state: UiState): SquareElements {
    const cell = squareToCell(square, state.orientation);
    return squares[cell.row * 8 + cell.col] as SquareElements;
  }

  function markDragSource(square: Square, state: UiState): void {
    elementFor(square, state).piece.classList.add('is-dragging');
  }

  function squareFromEvent(event: PointerEvent): Square | null {
    if (!current) return null;
    return squareAtPoint(board.getBoundingClientRect(), event.clientX, event.clientY, current.orientation);
  }

  function placeGhost(event: PointerEvent): void {
    if (!ghost) return;
    ghost.style.left = `${event.clientX}px`;
    ghost.style.top = `${event.clientY}px`;
  }

  function setHover(square: Square | null): void {
    hovered?.classList.remove('is-hover');
    hovered = square !== null && current ? elementFor(square, current).root : null;
    hovered?.classList.add('is-hover');
  }

  function endDrag(): void {
    ghost?.remove();
    ghost = null;
    setHover(null);
    board.classList.remove('is-dragging');
  }

  board.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !current) return;
    const square = squareFromEvent(event);
    if (square === null) return;
    event.preventDefault();
    const selected = current.selected;

    if (selected !== null && selected !== square) {
      // With a piece already selected, a press elsewhere is a move or a reselection.
      controller.clickSquare(square);
      freshSelection = true;
      if (current.selected !== square) return;
    } else if (selected === square) {
      freshSelection = false;
    } else {
      if (!controller.beginDrag(square)) return;
      freshSelection = true;
    }
    tracker.down(square, event.clientX, event.clientY);
    board.setPointerCapture(event.pointerId);
  });

  board.addEventListener('pointermove', (event) => {
    if (!tracker.active || !current) return;
    const source = tracker.source;
    if (tracker.move(event.clientX, event.clientY) && source !== null) {
      const piece = shownEntry(current).position.board[source];
      if (piece) {
        const size = board.getBoundingClientRect().width / 8;
        ghost = h('span', { class: `${pieceClass(piece)} piece-ghost`, text: pieceGlyph(piece.type) });
        ghost.style.fontSize = `${size * 0.82}px`;
        wrapper.append(ghost);
        markDragSource(source, current);
        board.classList.add('is-dragging');
      }
    }
    if (tracker.dragging) {
      placeGhost(event);
      setHover(squareFromEvent(event));
    }
  });

  board.addEventListener('pointerup', (event) => {
    if (!tracker.active) return;
    const result = tracker.up(squareFromEvent(event));
    endDrag();
    if (!result) return;
    if (result.kind === 'drop') controller.drop(result.from, result.to);
    else if (!freshSelection) controller.clickSquare(result.square);
    if (current) refresh(current);
  });

  board.addEventListener('pointercancel', () => {
    tracker.cancel();
    endDrag();
    if (current) refresh(current);
  });

  return {
    element: wrapper,
    refresh,
    update(state, previous) {
      const unchanged =
        previous !== null &&
        previous.timeline === state.timeline &&
        previous.cursor === state.cursor &&
        previous.selected === state.selected &&
        previous.targets === state.targets &&
        previous.orientation === state.orientation &&
        previous.mode === state.mode &&
        previous.thinking === state.thinking;
      if (unchanged) {
        current = state;
        return;
      }
      refresh(state);
    },
  };
}
