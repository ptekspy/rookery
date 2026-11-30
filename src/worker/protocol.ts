import type { SearchInfo, SearchLimits } from '../game/searcher';

/**
 * Messages exchanged between the page and the bot worker. Everything here
 * must survive structured cloning, so states and moves are plain data.
 */
export interface SearchRequest<S> {
  readonly type: 'search';
  /** Echoed back in every response so stale answers can be ignored. */
  readonly id: number;
  /** Registry name of the bot to use. */
  readonly bot: string;
  readonly state: S;
  readonly limits: SearchLimits;
  readonly seed: number;
}

export interface SearchDone<M> {
  readonly type: 'result';
  readonly id: number;
  readonly move: M;
  readonly nodes: number;
  readonly depth: number;
  readonly score: number | null;
  readonly pv: readonly M[];
  readonly elapsedMs: number;
}

export interface SearchProgress<M> {
  readonly type: 'info';
  readonly id: number;
  readonly info: SearchInfo<M>;
}

export interface SearchFailed {
  readonly type: 'error';
  readonly id: number;
  /** True when the bot (or the rules beneath it) threw NotImplementedError. */
  readonly notImplemented: boolean;
  readonly message: string;
}

export type WorkerRequest<S> = SearchRequest<S>;
export type WorkerResponse<M> = SearchDone<M> | SearchProgress<M> | SearchFailed;

/** The slice of the Worker API the client depends on, so tests can substitute a fake. */
export interface WorkerLike<S, M> {
  postMessage(message: WorkerRequest<S>): void;
  terminate(): void;
  onmessage: ((event: { data: WorkerResponse<M> }) => void) | null;
  onerror: ((event: { message?: string }) => void) | null;
}
