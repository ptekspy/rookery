/**
 * Thrown by every part of the chess engine that has not been written yet.
 *
 * The UI, the worker and the CLIs all recognise this error and degrade
 * gracefully (sandbox mode, a banner, a clear exit message) instead of
 * crashing. Use {@link isNotImplemented} rather than `instanceof` when the
 * error may have crossed a worker boundary, where prototypes are lost.
 */
export class NotImplementedError extends Error {
  readonly feature: string;

  constructor(feature: string) {
    super(`Not implemented: ${feature}`);
    this.name = 'NotImplementedError';
    this.feature = feature;
  }
}

/** Thrown when text (FEN, SAN, coordinate notation, CLI input) cannot be understood. */
export class ParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ParseError';
  }
}

/** Thrown when a move is well-formed but not legal in the position it was given for. */
export class IllegalMoveError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IllegalMoveError';
  }
}

/** True for a NotImplementedError, including one rebuilt from a structured-clone copy. */
export function isNotImplemented(error: unknown): boolean {
  if (error instanceof NotImplementedError) return true;
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'NotImplementedError'
  );
}

/** Best-effort human-readable message for anything that can be thrown. */
export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return typeof error === 'string' ? error : String(error);
}
