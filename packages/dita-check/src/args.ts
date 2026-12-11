import { isFailOn, type FailOn } from './exitCodes';

export interface Args {
  map?: string;
  root?: string;
  ditaval?: string;
  failOn: FailOn;
  json: boolean;
  help: boolean;
  version: boolean;
}

/** The command line is wrong. The message says how; cli.ts adds the usage and exits with 2. */
export class UsageError extends Error {}

const VALUE_OPTIONS = new Set(['--root', '--ditaval', '--fail-on']);

export function parseArgs(argv: readonly string[]): Args {
  const args: Args = { failOn: 'error', json: false, help: false, version: false };
  const seen = new Set<string>();
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') args.json = true;
    else if (a === '--help' || a === '-h') args.help = true;
    else if (a === '--version' || a === '-v') args.version = true;
    else if (VALUE_OPTIONS.has(a)) {
      const value = argv[++i];
      if (value === undefined) throw new UsageError(`${a} needs a value`);
      if (seen.has(a)) throw new UsageError(`${a} given more than once`);
      seen.add(a);
      if (a === '--root') args.root = value;
      else if (a === '--ditaval') args.ditaval = value;
      else if (isFailOn(value)) args.failOn = value;
      else throw new UsageError(`--fail-on takes "error" or "warning", not "${value}"`);
    } else if (a.startsWith('-')) throw new UsageError(`unknown option ${a}`);
    else positional.push(a);
  }
  if (args.help || args.version) return args;
  if (positional.length === 0) throw new UsageError('no map given');
  if (positional.length > 1) throw new UsageError(`one map at a time, not ${positional.length}`);
  args.map = positional[0];
  return args;
}
