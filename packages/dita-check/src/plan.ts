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
  /** Look for files no map reaches. */
  orphans?: OrphanOptions;
  /** As given on the command line (relative to where it runs) or absolute from the config file. */
  baseline?: string;
  updateBaseline: boolean;
}

/**
 * What to run, from the command line and the config file. The command line wins over the config file, and the
 * config file over the defaults. Maps named on the command line replace the config's list as a whole: merging
 * two lists would run maps nobody asked for in this run.
 */
export function plan(args: Args, config: Config | undefined): Plan {
  const entries: MapEntry[] | undefined =
    args.maps.length > 0 ? args.maps.map((map) => ({ map, ditaval: args.ditaval })) : config?.maps;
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
    ...(config?.orphans === undefined ? {} : { orphans: config.orphans }),
    baseline,
    updateBaseline: args.updateBaseline,
  };
}
