// What the command line says: which maps to read, where the output goes, and the language to use when the
// project does not say one.

export class UsageError extends Error {}

export interface Args {
  /** As given; relative to the working folder. */
  maps: string[];
  root?: string;
  ditaval?: string;
  config?: string;
  /** The file to write the feed to; relative to the working folder. Default: standard output. */
  out?: string;
  lang?: string;
  help: boolean;
  version: boolean;
}

const VALUE_OPTIONS = new Set(['--root', '--map', '--ditaval', '--config', '--out', '--lang']);

export function parseArgs(argv: readonly string[]): Args {
  const args: Args = { maps: [], help: false, version: false };
  const seen = new Set<string>();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') args.help = true;
    else if (a === '--version' || a === '-v') args.version = true;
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
      else if (a === '--config') args.config = value;
      else if (a === '--out') args.out = value;
      else {
        if (value.trim() === '') throw new UsageError('--lang needs a language code, such as en-US');
        args.lang = value.trim();
      }
    } else if (a.startsWith('-')) throw new UsageError(`unknown option ${a}`);
    else throw new UsageError(`unexpected argument "${a}"; name the maps with --map`);
  }
  return args;
}
