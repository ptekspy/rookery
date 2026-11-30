import { errorMessage, isNotImplemented } from '../core/errors';
import type { BotRegistry } from '../game/registry';
import type { WorkerRequest, WorkerResponse } from './protocol';

/**
 * The worker's request handler, separated from the worker global so it can
 * run (and be tested) anywhere. It never throws: every failure, including a
 * bot that is not implemented, becomes an `error` response.
 */
export function handleWorkerRequest<S, M>(
  request: WorkerRequest<S>,
  registry: BotRegistry<S, M>,
  post: (response: WorkerResponse<M>) => void,
  now: () => number = () => performance.now(),
): void {
  const { id } = request;
  try {
    const searcher = registry.create(request.bot, { seed: request.seed });
    const startedAt = now();
    const result = searcher.search(request.state, request.limits, {
      now,
      onInfo: (info) => post({ type: 'info', id, info: { ...info, pv: [...info.pv] } }),
    });
    post({
      type: 'result',
      id,
      move: result.move,
      nodes: result.nodes,
      depth: result.depth,
      score: result.score,
      pv: [...result.pv],
      elapsedMs: now() - startedAt,
    });
  } catch (error) {
    post({ type: 'error', id, notImplemented: isNotImplemented(error), message: errorMessage(error) });
  }
}
