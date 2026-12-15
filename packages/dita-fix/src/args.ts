// What the command line says: which command, what it works on, and whether it may write. Nothing is written
// unless `--write` is given.

export class UsageError extends Error {}

export type Command = 'links' | 'rename';

export interface Args {
  command?: Command;
  /** `links`: none. `rename`: the old and the new path, relative to the working folder. */
  paths: string[];
  /** As given; relative to the working folder. */
  maps: string[];
  root?: string;
  ditaval?: string;
  config?: string;
  write: boolean;
  acceptCase: boolean;
  json: boolean;
  help: boolean;
  version: boolean;
}

const VALUE_OPTIONS = new Set(['--root', '--map', '--ditaval', '--config']);

export function parseArgs(argv: readonly string[]): Args {
  const args: Args = { paths: [], maps: [], write: false, acceptCase: false, json: false, help: false, version: false };
  const seen = new Set<string>();
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') args.help = true;
    else if (a === '--version' || a === '-v') args.version = true;
    else if (a === '--write') args.write = true;
    else if (a === '--accept-case') args.acceptCase = true;
    else if (a === '--json') args.json = true;
    else if (VALUE_OPTIONS.has(a)) {
      const value = argv[++i];
      if (value === undefined) throw new UsageError(`${a} needs a value`);
      // --map may be given more than once: a project often has several maps.
      if (a === '--map') {
        args.maps.push(value);
        continue;
      }
      if (seen.has(a)) throw new UsageError(`${a} given more than once`);
      seen.add(a);
      if (a === '--root') args.root = value;
      else if (a === '--ditaval') args.ditaval = value;
      else args.config = value;
    } else if (a.startsWith('-')) throw new UsageError(`unknown option ${a}`);
    else positional.push(a);
  }
  if (args.help || args.version) return args;

  const [command, ...rest] = positional;
  if (command === undefined) throw new UsageError('say what to do: links or rename');
  if (command !== 'links' && command !== 'rename') throw new UsageError(`unknown command "${command}" (known: links, rename)`);
  args.command = command;
  args.paths = rest;

  if (command === 'links') {
    if (rest.length > 0) throw new UsageError(`links takes no paths (got "${rest[0]}"); name the maps with --map`);
  } else {
    if (rest.length !== 2) throw new UsageError('rename takes the old path and the new path: dita-fix rename <from> <to>');
    if (args.acceptCase) throw new UsageError('--accept-case belongs to links');
  }
  return args;
}
