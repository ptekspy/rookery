import type { Move } from '../core/types';
import type { ChessState } from '../engine/chessGame';
import type { ChessRules } from '../engine/rules';
import { BotClient } from '../worker/client';
import type { WorkerLike } from '../worker/protocol';
import { createBoardView } from './boardView';
import { GameController } from './controller';
import { button, h, type View } from './dom';
import { createFenBox } from './fenBoxView';
import { createMoveListView } from './moveListView';
import { createNewGameDialog } from './newGameDialog';
import { createPlayerBar } from './playerBarView';
import { createPromotionView } from './promotionView';
import { SettingsStore, type Settings } from './settings';
import { createSettingsDialog } from './settingsDialog';
import { initialState, type UiState } from './state';
import { createBannerView, createStatusView } from './statusView';
import { createUiStore } from './store';

export interface AppOptions {
  readonly root: HTMLElement;
  readonly rules: ChessRules;
  /** Creates the bot worker; null if workers cannot be used. */
  readonly spawnWorker: (() => WorkerLike<ChessState, Move>) | null;
  readonly storage?: SettingsStore;
}

const TICK_MS = 100;

function isTypingTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement;
}

/** Build the interface inside `root`, wire it to a controller and start the first game. */
export function mountApp(options: AppOptions): { controller: GameController; dispose(): void } {
  const storage = options.storage ?? SettingsStore.fromBrowser();
  let settings: Settings = storage.loadSettings();
  const store = createUiStore(initialState(storage.loadSetup()));
  const bots = options.spawnWorker ? new BotClient<ChessState, Move>(options.spawnWorker) : null;
  const controller = new GameController({
    rules: options.rules,
    store,
    settings: () => settings,
    bots,
    now: () => performance.now(),
  });

  const board = createBoardView({ controller, settings: () => settings });
  const promotion = createPromotionView(controller);
  board.element.append(promotion.element);

  const applyTheme = (): void => {
    document.documentElement.dataset.theme = settings.theme;
  };
  const settingsDialog = createSettingsDialog(
    store,
    () => settings,
    (next) => {
      settings = next;
      storage.saveSettings(next);
      applyTheme();
      board.refresh(store.state);
    },
  );
  const newGameDialog = createNewGameDialog(store, (setup) => {
    storage.saveSetup(setup);
    controller.newGame(setup);
  });

  const topBar = createPlayerBar('top');
  const bottomBar = createPlayerBar('bottom');
  const banners = createBannerView(store, controller);
  const status = createStatusView();
  const moves = createMoveListView(controller);
  const fen = createFenBox(store, controller);
  const views: Array<View<UiState>> = [
    board,
    promotion,
    topBar,
    bottomBar,
    banners,
    status,
    moves,
    fen,
    newGameDialog,
    settingsDialog,
  ];

  const header = h('header', { class: 'app-header' }, [
    h('h1', { class: 'brand' }, [h('span', { class: 'brand-mark', text: '♜︎', attrs: { 'aria-hidden': 'true' } }), 'Rookery']),
    h('nav', { class: 'toolbar', attrs: { 'aria-label': 'Game controls' } }, [
      button('New game', 'New game (N)', () => store.dispatch({ type: 'dialog/opened', dialog: 'new-game' }), 'btn btn-primary'),
      button('Flip', 'Flip the board (F)', () => controller.flip()),
      button('Settings', 'Settings', () => store.dispatch({ type: 'dialog/opened', dialog: 'settings' })),
    ]),
  ]);
  const layout = h('main', { class: 'layout' }, [
    h('div', { class: 'board-column' }, [banners.element, topBar.element, board.element, bottomBar.element]),
    h('aside', { class: 'side-column' }, [status.element, moves.element, fen.element]),
  ]);
  options.root.replaceChildren(header, layout, newGameDialog.element, settingsDialog.element);
  applyTheme();

  const render = (state: UiState, previous: UiState | null): void => {
    for (const view of views) view.update(state, previous);
  };
  const unsubscribe = store.subscribe(render);
  render(store.state, null);

  const onKey = (event: KeyboardEvent): void => {
    if (isTypingTarget(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
    if (store.state.dialog !== 'none') return;
    switch (event.key) {
      case 'ArrowLeft':
        controller.navigate('previous');
        break;
      case 'ArrowRight':
        controller.navigate('next');
        break;
      case 'Home':
        controller.navigate('start');
        break;
      case 'End':
        controller.navigate('end');
        break;
      case 'f':
        controller.flip();
        break;
      case 'n':
        store.dispatch({ type: 'dialog/opened', dialog: 'new-game' });
        break;
      case 'Escape':
        controller.cancelPromotion();
        store.dispatch({ type: 'selection/cleared' });
        break;
      default:
        return;
    }
    event.preventDefault();
  };
  document.addEventListener('keydown', onKey);
  const timer = window.setInterval(() => controller.tick(), TICK_MS);

  controller.newGame(store.state.setup);

  return {
    controller,
    dispose() {
      window.clearInterval(timer);
      document.removeEventListener('keydown', onKey);
      unsubscribe();
      controller.dispose();
      bots?.dispose();
    },
  };
}
