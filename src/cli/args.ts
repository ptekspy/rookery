import { ParseError } from '../core/errors';

export type OptionKind = 'string' | 'number' | 'boolean';

export interface OptionSpec {
  readonly kind: OptionKind;
  readonly description: string;
  readonly default?: string | number | boolean;
  /** Placeholder shown in the help text, e.g. "N" or "FILE". */
  readonly placeholder?: string;
}

export type OptionSpecs = Readonly<Record<string, OptionSpec>>;

export interface ParsedArgs {
  readonly values: Readonly<Record<string, string | number | boolean | undefined>>;
  readonly positionals: readonly string[];
}

/**
 * Minimal long-option parser: `--name value`, `--name=value`, bare `--flag`
 * and `--no-flag` for booleans, `--` to end options. Unknown options and
 * malformed numbers raise ParseError so a typo never silently changes a run.
 */
export function parseArgs(argv: readonly string[], specs: OptionSpecs): ParsedArgs {
  const values: Record<string, string | number | boolean | undefined> = {};
  for (const [name, spec] of Object.entries(specs)) {
    if (spec.default !== undefined) values[name] = spec.default;
  }
  const positionals: string[] = [];

  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index] as string;
    if (arg === '--') {
      positionals.push(...argv.slice(index + 1));
      break;
    }
    if (!arg.startsWith('--')) {
      positionals.push(arg);
      continue;
    }
    const equals = arg.indexOf('=');
    let name = equals < 0 ? arg.slice(2) : arg.slice(2, equals);
    let inline: string | undefined = equals < 0 ? undefined : arg.slice(equals + 1);

    let spec = specs[name];
    if (!spec && name.startsWith('no-') && specs[name.slice(3)]?.kind === 'boolean') {
      name = name.slice(3);
      spec = specs[name];
      inline = inline ?? 'false';
    }
    if (!spec) throw new ParseError(`Unknown option --${name}`);

    if (spec.kind === 'boolean') {
      const text = inline ?? 'true';
      if (text !== 'true' && text !== 'false') {
        throw new ParseError(`Option --${name} takes no value (or true/false), got "${text}"`);
      }
      values[name] = text === 'true';
      continue;
    }

    let text = inline;
    if (text === undefined) {
      text = argv[index + 1];
      index += 1;
      if (text === undefined) throw new ParseError(`Option --${name} needs a value`);
    }
    if (spec.kind === 'number') {
      const value = Number(text);
      if (text.trim() === '' || !Number.isFinite(value)) {
        throw new ParseError(`Option --${name} needs a number, got "${text}"`);
      }
      values[name] = value;
    } else {
      values[name] = text;
    }
  }
  return { values, positionals };
}

/** Usage text generated from the option specs. */
export function formatHelp(usage: string, summary: string, specs: OptionSpecs): string {
  const rows = Object.entries(specs).map(([name, spec]) => {
    const placeholder = spec.kind === 'boolean' ? '' : ` <${spec.placeholder ?? spec.kind}>`;
    const fallback = spec.default === undefined || spec.default === false ? '' : ` (default: ${String(spec.default)})`;
    return [`  --${name}${placeholder}`, spec.description + fallback] as const;
  });
  const width = Math.max(...rows.map(([left]) => left.length)) + 2;
  return [
    `Usage: ${usage}`,
    '',
    summary,
    '',
    'Options:',
    ...rows.map(([left, right]) => left.padEnd(width) + right),
  ].join('\n');
}

export function getString(args: ParsedArgs, name: string): string | undefined {
  const value = args.values[name];
  return typeof value === 'string' ? value : undefined;
}

export function getNumber(args: ParsedArgs, name: string): number | undefined {
  const value = args.values[name];
  return typeof value === 'number' ? value : undefined;
}

export function getFlag(args: ParsedArgs, name: string): boolean {
  return args.values[name] === true;
}

/** Parse "a,b,c" into numbers, insisting on an exact count. */
export function parseNumberList(text: string, count: number, optionName: string): number[] {
  const parts = text.split(',').map((part) => Number(part.trim()));
  if (parts.length !== count || parts.some((part) => !Number.isFinite(part))) {
    throw new ParseError(`Option --${optionName} needs ${count} comma-separated numbers, got "${text}"`);
  }
  return parts;
}
