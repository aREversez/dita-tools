// What the command line says: the command, the words to look for, how the index is made (the maps) or where it is
// read from, how the hits are filtered and shown, and what the chunk feed is cut by.

export class UsageError extends Error {}

export type Command = 'query' | 'index' | 'chunks';

export interface Args {
  command?: Command;
  /** The words of a `query`, as one string. */
  query?: string;
  /** As given; relative to the working folder. */
  maps: string[];
  root?: string;
  ditaval?: string;
  config?: string;
  /** A saved index to query instead of reading the project. */
  index?: string;
  /** `index`: the file to write the index to. `chunks`: the file to write the feed to, instead of standard output. */
  out?: string;
  /** `chunks`: the most characters a chunk holds when it can be split. */
  maxChars?: number;
  lang?: string;
  in?: string;
  kind?: 'prose' | 'code';
  elements: string[];
  limit?: number;
  offset?: number;
  json: boolean;
  help: boolean;
  version: boolean;
}

const VALUE_OPTIONS = new Set(['--root', '--map', '--ditaval', '--config', '--index', '--out', '--lang', '--in', '--kind', '--element', '--limit', '--offset', '--max-chars']);
/** What only `query`, only `index` or `chunks`, or only `chunks` takes. */
const ONLY_QUERY = ['--index', '--lang', '--in', '--kind', '--element', '--limit', '--offset', '--json'];
const ONLY_FILE = ['--out'];
const ONLY_CHUNKS = ['--max-chars'];
const SCOPE = ['--map', '--root', '--ditaval', '--config'];

const count = (option: string, value: string, min: number): number => {
  if (!/^\d+$/.test(value) || Number(value) < min) throw new UsageError(`${option} needs a whole number of ${min} or more`);
  return Number(value);
};

export function parseArgs(argv: readonly string[]): Args {
  const args: Args = { maps: [], elements: [], json: false, help: false, version: false };
  const seen = new Set<string>();
  const words: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') args.help = true;
    else if (a === '--version' || a === '-v') args.version = true;
    else if (a === '--json') {
      args.json = true;
      seen.add(a);
    } else if (VALUE_OPTIONS.has(a)) {
      const value = argv[++i];
      if (value === undefined) throw new UsageError(`${a} needs a value`);
      // --map and --element may be given more than once.
      if (a === '--map') {
        args.maps.push(value);
        seen.add(a);
        continue;
      }
      if (a === '--element') {
        args.elements.push(value);
        seen.add(a);
        continue;
      }
      if (seen.has(a)) throw new UsageError(`${a} given more than once`);
      seen.add(a);
      if (a === '--root') args.root = value;
      else if (a === '--ditaval') args.ditaval = value;
      else if (a === '--config') args.config = value;
      else if (a === '--index') args.index = value;
      else if (a === '--out') args.out = value;
      else if (a === '--in') args.in = value;
      else if (a === '--limit') args.limit = count(a, value, 0);
      else if (a === '--offset') args.offset = count(a, value, 0);
      else if (a === '--max-chars') args.maxChars = count(a, value, 1);
      else if (a === '--kind') {
        if (value !== 'prose' && value !== 'code') throw new UsageError('--kind is prose or code');
        args.kind = value;
      } else {
        if (value.trim() === '') throw new UsageError('--lang needs a language code, such as en-US');
        args.lang = value.trim();
      }
    } else if (a.startsWith('-') && a !== '-') throw new UsageError(`unknown option ${a}`);
    else words.push(a);
  }
  if (args.help || args.version) return args;

  const [command, ...rest] = words;
  if (command === undefined) throw new UsageError('say what to do: query, index or chunks');
  if (command !== 'query' && command !== 'index' && command !== 'chunks') throw new UsageError(`unknown command "${command}": query, index or chunks`);
  args.command = command;
  if (command === 'query') {
    // The words are one query: `dita-search query save as` is the two words, both needed; a phrase needs quotes the shell passes on.
    if (rest.length === 0) throw new UsageError('query needs the words to look for');
    args.query = rest.join(' ');
  } else if (rest.length > 0) throw new UsageError(`unexpected argument "${rest[0]}"; ${command} takes only options`);

  const notFor = command === 'query' ? [...ONLY_FILE, ...ONLY_CHUNKS] : command === 'index' ? [...ONLY_QUERY, ...ONLY_CHUNKS] : ONLY_QUERY;
  for (const o of notFor) if (seen.has(o)) throw new UsageError(`${o} is not an option of ${command}`);
  if (command === 'index' && args.out === undefined) throw new UsageError('index needs --out <file>');
  if (args.index !== undefined) {
    const named = SCOPE.find((o) => seen.has(o));
    if (named !== undefined) throw new UsageError(`${named} and --index together: a saved index is not read from the project again`);
  }
  return args;
}
