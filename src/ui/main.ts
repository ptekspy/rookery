import type { Move } from '../core/types';
import { createChessRules, type ChessState } from '../engine';
import type { WorkerLike } from '../worker/protocol';
import { mountApp } from './app';
import './styles/base.css';
import './styles/themes.css';
import './styles/board.css';
import './styles/panels.css';
import './styles/dialogs.css';

function spawnBotWorker(): WorkerLike<ChessState, Move> {
  const worker = new Worker(new URL('../worker/botWorker.ts', import.meta.url), { type: 'module' });
  return worker as unknown as WorkerLike<ChessState, Move>;
}

const root = document.getElementById('app');
if (!root) throw new Error('Missing #app element');

mountApp({
  root,
  rules: createChessRules(),
  spawnWorker: typeof Worker === 'undefined' ? null : spawnBotWorker,
});
