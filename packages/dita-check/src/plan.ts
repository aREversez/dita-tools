import { nodePlatform } from '@dita-viewer/core/node';
import type { ProfilingPreferences } from '@dita-viewer/core';
import { samePath } from 'dita-project';
import { resolve } from 'node:path';
import type { Args } from './args';
import { UsageError } from './args';
import type { ChecksOverride, MapEntry } from './check';
import type { Config } from './config';
import type { FailOn } from './exitCodes';
import type { OrphanOptions } from './orphans';

export interface Plan {
  entries: MapEntry[];
  root?: string;
  failOn: FailOn;
  checks?: ChecksOverride;
  /** The profiling attributes and values the project allows; absent: none are configured. */
  profiling?: ProfilingPreferences;
  /** Look for files no map reaches. */
  orphans?: OrphanOptions;
  /** Absolute paths to the term files; absent: no terminology check. */
  terms?: string[];
  /** As given on the command line (relative to where it runs) or absolute from the config file. */
  baseline?: string;
  updateBaseline: boolean;
}

/**
 * What to run, from the command line and the config file. The command line wins over the config file, and the
 * config file over the defaults. Maps named on the command line replace the config's list as a whole: merging
 * two lists would run maps nobody asked for in this run.
 *
 * A map named on the command line that the config lists too keeps the DITAVAL the config gives it, unless the command
 * line gives one: naming the map is not asking for it unfiltered. Otherwise `dita-check a.ditamap` would report what
 * the run of the config leaves out, a baseline made by that run would not fit it, and `dita-fix` and `dita-text`,
 * which keep the DITAVAL, would be about different content than the check. The map is matched as the file system
 * matches it (`caseSensitive`), with `cwd` as the folder a relative path is from.
 */
export function plan(args: Args, config: Config | undefined, cwd: string = process.cwd(), caseSensitive: boolean = nodePlatform.path.caseSensitive): Plan {
  const configured = config?.maps ?? [];
  const entries: MapEntry[] | undefined =
    args.maps.length > 0
      ? args.maps.map((map): MapEntry => {
          if (args.ditaval !== undefined) return { map, ditaval: args.ditaval };
          const abs = resolve(cwd, map);
          return { map, ditaval: configured.find((c) => samePath(c.map, abs, caseSensitive))?.ditaval };
        })
      : config?.maps;
  if (entries === undefined) throw new UsageError('no map given: name one on the command line, or list "maps" in a dita-check.json');
  const baseline = args.baseline ?? config?.baseline;
  if (args.updateBaseline && baseline === undefined) {
    throw new UsageError('--update-baseline needs a baseline to write: name it with --baseline, or set "baseline" in dita-check.json');
  }
  return {
    entries,
    root: args.root ?? config?.root,
    failOn: args.failOn ?? config?.failOn ?? 'error',
    checks: config?.checks,
    ...(config?.profiling === undefined ? {} : { profiling: config.profiling }),
    ...(config?.orphans === undefined ? {} : { orphans: config.orphans }),
    ...(config?.terms === undefined ? {} : { terms: config.terms }),
    baseline,
    updateBaseline: args.updateBaseline,
  };
}
