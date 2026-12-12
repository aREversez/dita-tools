import { isFailOn, type FailOn } from './exitCodes';

export interface Args {
  /** The maps named on the command line; empty when they come from the config file. */
  maps: string[];
  root?: string;
  ditaval?: string;
  config?: string;
  baseline?: string;
  updateBaseline: boolean;
  /** Undefined when not given, so that the config file's value can apply. */
  failOn?: FailOn;
  json: boolean;
  help: boolean;
  version: boolean;
}

/** The command line is wrong. The message says how; cli.ts adds the usage and exits with 2. */
export class UsageError extends Error {}

const VALUE_OPTIONS = new Set(['--root', '--ditaval', '--config', '--baseline', '--fail-on']);

export function parseArgs(argv: readonly string[]): Args {
  const args: Args = { maps: [], updateBaseline: false, json: false, help: false, version: false };
  const seen = new Set<string>();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') args.json = true;
    else if (a === '--update-baseline') args.updateBaseline = true;
    else if (a === '--help' || a === '-h') args.help = true;
    else if (a === '--version' || a === '-v') args.version = true;
    else if (VALUE_OPTIONS.has(a)) {
      const value = argv[++i];
      if (value === undefined) throw new UsageError(`${a} needs a value`);
      if (seen.has(a)) throw new UsageError(`${a} given more than once`);
      seen.add(a);
      if (a === '--root') args.root = value;
      else if (a === '--ditaval') args.ditaval = value;
      else if (a === '--config') args.config = value;
      else if (a === '--baseline') args.baseline = value;
      else if (isFailOn(value)) args.failOn = value;
      else throw new UsageError(`--fail-on takes "error" or "warning", not "${value}"`);
    } else if (a.startsWith('-')) throw new UsageError(`unknown option ${a}`);
    else args.maps.push(a);
  }
  if (args.help || args.version) return args;
  if (args.updateBaseline && args.json) throw new UsageError('--update-baseline writes a file and prints no report; it cannot be combined with --json');
  if (args.ditaval !== undefined && args.maps.length === 0) throw new UsageError('--ditaval needs the map it applies to on the command line');
  if (args.ditaval !== undefined && args.maps.length > 1) {
    throw new UsageError('--ditaval applies to one map; give each map its own in dita-check.json ("maps": [{ "map": ..., "ditaval": ... }])');
  }
  return args;
}
