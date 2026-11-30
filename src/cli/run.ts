import { ParseError, errorMessage, isNotImplemented } from '../core/errors';

/** Exit codes shared by the CLIs. */
export const EXIT_OK = 0;
export const EXIT_FAILURE = 1;
export const EXIT_NOT_IMPLEMENTED = 2;
export const EXIT_USAGE = 64;

export interface CliIo {
  out(line: string): void;
  err(line: string): void;
}

export const consoleIo: CliIo = {
  out: (line) => console.log(line),
  err: (line) => console.error(line),
};

/**
 * Run a CLI body and translate what it throws into an exit code and a
 * one-line message: a missing engine is reported as such instead of as a
 * stack trace, and bad arguments point at --help.
 */
export function runCli(main: (io: CliIo) => number | void, io: CliIo = consoleIo): number {
  try {
    return main(io) ?? EXIT_OK;
  } catch (error) {
    if (isNotImplemented(error)) {
      io.err(`The chess engine is not implemented yet (${errorMessage(error)}).`);
      io.err('This command will work once src/engine provides real rules and bots.');
      return EXIT_NOT_IMPLEMENTED;
    }
    if (error instanceof ParseError) {
      io.err(`${error.message}\nRun with --help for usage.`);
      return EXIT_USAGE;
    }
    io.err(error instanceof Error && error.stack ? error.stack : errorMessage(error));
    return EXIT_FAILURE;
  }
}
