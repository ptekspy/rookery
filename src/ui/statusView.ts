import type { GameController } from './controller';
import { button, clear, h, type View } from './dom';
import { liveEntry, playerKind, type UiState } from './state';
import type { UiStore } from './store';
import { describeGameOver, formatNodes, formatScore, playerLabel } from './text';

/** One line saying whose move it is, or what the bot is doing. */
export function statusText(state: UiState): string {
  if (state.gameOver) return 'Game over';
  if (state.mode === 'sandbox') return 'Sandbox mode · move any piece anywhere';
  const turn = liveEntry(state).position.turn;
  const side = turn === 'w' ? 'White' : 'Black';
  if (state.thinking) return `${side} · ${playerLabel(state.setup, turn)} is thinking…`;
  if (state.cursor !== state.timeline.length - 1) return `Viewing move ${state.cursor} of ${state.timeline.length - 1}`;
  const check = liveEntry(state).check ? ' · check' : '';
  return playerKind(state, turn) === 'human' ? `${side} to move${check}` : `${side} · waiting for the bot`;
}

/**
 * The area above the board: the "engine not implemented" banner, error
 * banners and the game-over banner. Each is a live region so assistive
 * technology announces it.
 */
export function createBannerView(store: UiStore, controller: GameController): View<UiState> {
  const element = h('div', { class: 'banners' });

  return {
    element,
    update(state, previous) {
      if (previous && previous.banner === state.banner && previous.gameOver === state.gameOver) return;
      clear(element);
      const { banner, gameOver } = state;
      if (banner) {
        element.append(
          h('div', { class: `banner banner-${banner.kind}`, attrs: { role: banner.kind === 'error' ? 'alert' : 'status' } }, [
            h('div', { class: 'banner-body' }, [
              h('strong', { class: 'banner-title', text: banner.title }),
              h('span', { class: 'banner-text', text: banner.text }),
            ]),
            button('×', 'Dismiss', () => store.dispatch({ type: 'banner/dismissed' }), 'btn btn-icon btn-ghost'),
          ]),
        );
      }
      if (gameOver) {
        const text = describeGameOver(gameOver);
        element.append(
          h('div', { class: 'banner banner-result', attrs: { role: 'status' } }, [
            h('div', { class: 'banner-body' }, [
              h('strong', { class: 'banner-title', text: text.headline }),
              h('span', { class: 'banner-text', text: text.detail }),
            ]),
            button('New game', 'Start a new game', () => store.dispatch({ type: 'dialog/opened', dialog: 'new-game' }), 'btn btn-primary'),
            button('Rematch', 'Play again with the same settings', () => controller.newGame(state.setup), 'btn'),
          ]),
        );
      }
    },
  };
}

/** Status line plus the bot's last search report (depth, score, nodes, line). */
export function createStatusView(): View<UiState> {
  const status = h('p', { class: 'status-line', attrs: { role: 'status', 'aria-live': 'polite' } });
  const info = h('dl', { class: 'bot-info' });
  const element = h('section', { class: 'panel status-panel' }, [status, info]);

  function row(term: string, value: string): HTMLElement[] {
    return [h('dt', { text: term }), h('dd', { text: value })];
  }

  return {
    element,
    update(state, previous) {
      status.textContent = statusText(state);
      if (previous && previous.botInfo === state.botInfo) return;
      clear(info);
      const report = state.botInfo;
      info.hidden = report === null;
      if (!report) return;
      const seconds = report.elapsedMs / 1000;
      const speed = seconds > 0 ? `${formatNodes(Math.round(report.nodes / seconds))}/s` : '';
      info.append(
        ...row('Bot', report.bot),
        ...row('Depth', String(report.depth)),
        ...row('Score', formatScore(report.score)),
        ...row('Nodes', `${formatNodes(report.nodes)} ${speed}`.trim()),
        ...row('Line', report.pv.slice(0, 8).join(' ') || '–'),
      );
    },
  };
}
