// What the command line says: the two sides (their maps, roots, DITAVAL and language), where the feed and the report
// go, and whether unmatched text fails the run.

import { resolve } from 'node:path';

export class UsageError extends Error {}

export interface Args {
  /** As given; relative to the working folder. */
  srcMaps: string[];
  tgtMaps: string[];
  /** The folder a side's paths are relative to. */
  srcRoot: string;
  tgtRoot: string;
  srcDitaval?: string;
  tgtDitaval?: string;
  srcLang: string;
  tgtLang: string;
  /** The file to write the pairs feed to. Default: standard output. */
  out?: string;
  /** The file to write the CSV report of unmatched text to. Default: none. */
  report?: string;
  failOnUnmatched: boolean;
  help: boolean;
  version: boolean;
}

const VALUE_OPTIONS = new Set(['--src-map', '--tgt-map', '--src-root', '--tgt-root', '--src-ditaval', '--tgt-ditaval', '--src-lang', '--tgt-lang', '--out', '--report']);

const primary = (tag: string): string => tag.toLowerCase().replace(/_/g, '-').split('-')[0];

export function parseArgs(argv: readonly string[]): Args {
  const maps: Record<'src' | 'tgt', string[]> = { src: [], tgt: [] };
  const values = new Map<string, string>();
  let failOnUnmatched = false;
  let help = false;
  let version = false;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') help = true;
    else if (a === '--version' || a === '-v') version = true;
    else if (a === '--fail-on-unmatched') failOnUnmatched = true;
    else if (VALUE_OPTIONS.has(a)) {
      const value = argv[++i];
      if (value === undefined) throw new UsageError(`${a} needs a value`);
      // A side may have several maps, as a project often does.
      if (a === '--src-map' || a === '--tgt-map') {
        maps[a === '--src-map' ? 'src' : 'tgt'].push(value);
        continue;
      }
      if (values.has(a)) throw new UsageError(`${a} given more than once`);
      if ((a === '--src-lang' || a === '--tgt-lang') && value.trim() === '') throw new UsageError(`${a} needs a language code, such as en-US`);
      values.set(a, a.endsWith('-lang') ? value.trim() : value);
    } else if (a.startsWith('-')) throw new UsageError(`unknown option ${a}`);
    else throw new UsageError(`unexpected argument "${a}"; name the maps with --src-map and --tgt-map`);
  }

  if (!help && !version) {
    if (maps.src.length === 0) throw new UsageError('--src-map is needed: the map of the source language to start from');
    if (maps.tgt.length === 0) throw new UsageError('--tgt-map is needed: the map of the target language to start from');
    for (const [option, side] of [['--src-root', 'source'], ['--tgt-root', 'target']] as const) {
      if (!values.has(option)) throw new UsageError(`${option} is needed: the folder the ${side} side's paths are relative to. Files are paired by those paths, so a root that is the repository for one side and a language folder for the other would pair nothing`);
    }
    for (const [option, side] of [['--src-lang', 'source'], ['--tgt-lang', 'target']] as const) {
      if (!values.has(option)) throw new UsageError(`${option} is needed: the language of the ${side} side, such as ${side === 'source' ? 'en-US' : 'zh-CN'}`);
    }
    const [srcLang, tgtLang] = [values.get('--src-lang') as string, values.get('--tgt-lang') as string];
    if (primary(srcLang) === primary(tgtLang)) throw new UsageError(`both sides are in ${primary(srcLang)}: --src-lang ${srcLang} and --tgt-lang ${tgtLang}`);
    const [out, report] = [values.get('--out'), values.get('--report')];
    if (out !== undefined && report !== undefined && resolve(out) === resolve(report)) throw new UsageError('--out and --report name the same file');
  }

  const args: Args = {
    srcMaps: maps.src,
    tgtMaps: maps.tgt,
    srcRoot: values.get('--src-root') ?? '',
    tgtRoot: values.get('--tgt-root') ?? '',
    srcLang: values.get('--src-lang') ?? '',
    tgtLang: values.get('--tgt-lang') ?? '',
    failOnUnmatched,
    help,
    version,
  };
  for (const [option, key] of [['--src-ditaval', 'srcDitaval'], ['--tgt-ditaval', 'tgtDitaval'], ['--out', 'out'], ['--report', 'report']] as const) {
    const value = values.get(option);
    if (value !== undefined) args[key] = value;
  }
  return args;
}
