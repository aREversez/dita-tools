// What the server takes when it starts: the folder it may read, the maps it starts from, and the config file to
// read instead of dita-check.json in the working folder. These are defaults; a tool call can name its own.

export class UsageError extends Error {}

export interface Args {
  /** As given; relative to the working folder. */
  root?: string;
  /** As given; relative to the working folder. */
  maps: string[];
  /** As given; relative to the working folder. */
  config?: string;
  help: boolean;
  version: boolean;
  allowWrite: boolean;
}

const VALUE_OPTIONS = new Set(['--root', '--map', '--config']);

export function parseArgs(argv: readonly string[]): Args {
  const args: Args = { maps: [], help: false, version: false, allowWrite: false };
  let rest = false;
  const seen = new Set<string>();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (rest) args.maps.push(a);
    else if (a === '--') rest = true;
    else if (a === '--help' || a === '-h') args.help = true;
    else if (a === '--version' || a === '-v') args.version = true;
    else if (a === '--allow-write') args.allowWrite = true;
    else if (VALUE_OPTIONS.has(a)) {
      const value = argv[++i];
      if (value === undefined) throw new UsageError(`${a} needs a value`);
      // --map is the one option that may be given more than once: a project often has several maps.
      if (a === '--map') {
        args.maps.push(value);
        continue;
      }
      if (seen.has(a)) throw new UsageError(`${a} given more than once`);
      seen.add(a);
      if (a === '--root') args.root = value;
      else args.config = value;
    } else if (a.startsWith('-')) throw new UsageError(`unknown option ${a}`);
    else args.maps.push(a);
  }
  return args;
}
