/// <reference lib="webworker" />
import { plainMove } from '../core/move';
import type { Move } from '../core/types';
import { createChessBots, createChessRules, type ChessState } from '../engine';
import { handleWorkerRequest } from './host';
import type { WorkerRequest, WorkerResponse } from './protocol';

// Entry point of the bot worker. The registry is built once per worker; the
// page terminates and respawns the worker to cancel a search.
const registry = createChessBots(createChessRules());

/** Engine moves may carry private fields that cannot be cloned; send only the plain shape. */
function sanitise(response: WorkerResponse<Move>): WorkerResponse<Move> {
  switch (response.type) {
    case 'result':
      return { ...response, move: plainMove(response.move), pv: response.pv.map(plainMove) };
    case 'info':
      return { ...response, info: { ...response.info, pv: response.info.pv.map(plainMove) } };
    case 'error':
      return response;
  }
}

self.onmessage = (event: MessageEvent<WorkerRequest<ChessState>>) => {
  handleWorkerRequest(event.data, registry, (response) => self.postMessage(sanitise(response)));
};
