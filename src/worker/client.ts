import { NotImplementedError } from '../core/errors';
import type { SearchInfo, SearchLimits } from '../game/searcher';
import type { SearchDone, WorkerLike, WorkerResponse } from './protocol';

export interface BotSearchRequest<S, M> {
  readonly bot: string;
  readonly state: S;
  readonly limits: SearchLimits;
  readonly seed: number;
  readonly onInfo?: (info: SearchInfo<M>) => void;
}

/** Rejection reason for a search that was cancelled or superseded. */
export class SearchCancelledError extends Error {
  constructor() {
    super('Search cancelled');
    this.name = 'SearchCancelledError';
  }
}

interface Pending<M> {
  readonly id: number;
  readonly resolve: (result: SearchDone<M>) => void;
  readonly reject: (error: Error) => void;
  readonly onInfo?: (info: SearchInfo<M>) => void;
}

/**
 * Promise-based front end to the bot worker.
 *
 * One search runs at a time. Because a search is synchronous inside the
 * worker, the only way to stop it is to terminate the worker; `cancel` does
 * that and the next search lazily spawns a fresh one.
 */
export class BotClient<S, M> {
  private worker: WorkerLike<S, M> | null = null;
  private pending: Pending<M> | null = null;
  private nextId = 1;

  constructor(private readonly spawn: () => WorkerLike<S, M>) {}

  get busy(): boolean {
    return this.pending !== null;
  }

  search(request: BotSearchRequest<S, M>): Promise<SearchDone<M>> {
    this.cancel();
    const id = this.nextId++;
    let worker: WorkerLike<S, M>;
    try {
      worker = this.ensureWorker();
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
    return new Promise<SearchDone<M>>((resolve, reject) => {
      this.pending = { id, resolve, reject, onInfo: request.onInfo };
      worker.postMessage({
        type: 'search',
        id,
        bot: request.bot,
        state: request.state,
        limits: request.limits,
        seed: request.seed,
      });
    });
  }

  /** Abort the search in progress, if any. Its promise rejects with SearchCancelledError. */
  cancel(): void {
    const pending = this.pending;
    if (!pending) return;
    this.pending = null;
    this.disposeWorker();
    pending.reject(new SearchCancelledError());
  }

  /** Cancel and release the worker. The client can still be used afterwards. */
  dispose(): void {
    this.cancel();
    this.disposeWorker();
  }

  private ensureWorker(): WorkerLike<S, M> {
    if (this.worker) return this.worker;
    const worker = this.spawn();
    worker.onmessage = (event) => this.handle(event.data);
    worker.onerror = (event) => this.fail(new Error(event.message ?? 'The bot worker crashed'));
    this.worker = worker;
    return worker;
  }

  private disposeWorker(): void {
    if (!this.worker) return;
    this.worker.onmessage = null;
    this.worker.onerror = null;
    this.worker.terminate();
    this.worker = null;
  }

  private handle(response: WorkerResponse<M>): void {
    const pending = this.pending;
    if (!pending || response.id !== pending.id) return;
    switch (response.type) {
      case 'info':
        pending.onInfo?.(response.info);
        return;
      case 'result':
        this.pending = null;
        pending.resolve(response);
        return;
      case 'error':
        this.pending = null;
        pending.reject(
          response.notImplemented
            ? new NotImplementedError(response.message.replace(/^Not implemented: /, ''))
            : new Error(response.message),
        );
        return;
    }
  }

  private fail(error: Error): void {
    const pending = this.pending;
    this.pending = null;
    this.disposeWorker();
    pending?.reject(error);
  }
}
