import type { BotOptions, Searcher, SearcherFactory } from './searcher';

export interface BotDescriptor {
  readonly name: string;
  readonly description: string;
}

interface Entry<S, M> extends BotDescriptor {
  readonly factory: SearcherFactory<S, M>;
}

const NAME_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;

export class UnknownBotError extends Error {
  constructor(name: string, known: readonly string[]) {
    super(`Unknown bot "${name}". Registered bots: ${known.length > 0 ? known.join(', ') : '(none)'}`);
    this.name = 'UnknownBotError';
  }
}

/**
 * Named bot factories. The tournament runner, the benchmark and the browser
 * worker all look bots up here, so registering a searcher under a new name
 * (for instance a frozen copy of yesterday's `main`) is all it takes to pit
 * it against the others.
 */
export class BotRegistry<S, M> {
  private readonly entries = new Map<string, Entry<S, M>>();

  register(name: string, factory: SearcherFactory<S, M>, description = ''): this {
    if (!NAME_PATTERN.test(name)) {
      throw new Error(`Invalid bot name "${name}": use lower-case letters, digits, "-" and "_"`);
    }
    if (this.entries.has(name)) throw new Error(`Bot "${name}" is already registered`);
    this.entries.set(name, { name, factory, description });
    return this;
  }

  has(name: string): boolean {
    return this.entries.has(name);
  }

  /** Registered names in registration order. */
  names(): string[] {
    return [...this.entries.keys()];
  }

  describe(): BotDescriptor[] {
    return [...this.entries.values()].map(({ name, description }) => ({ name, description }));
  }

  create(name: string, options: BotOptions): Searcher<S, M> {
    const entry = this.entries.get(name);
    if (!entry) throw new UnknownBotError(name, this.names());
    return entry.factory(options);
  }

  /** The names from `required` that are not registered. */
  missing(required: readonly string[]): string[] {
    return required.filter((name) => !this.entries.has(name));
  }

  /** Throws unless every name in `required` is registered. */
  requireAll(required: readonly string[]): void {
    const missing = this.missing(required);
    if (missing.length > 0) {
      throw new Error(`Bot registry is missing required bots: ${missing.join(', ')}`);
    }
  }
}
