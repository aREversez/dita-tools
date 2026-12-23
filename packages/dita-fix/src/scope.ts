// Where one run looks: the root it may read and write, and the maps it starts from. Maps named on the command
// line win over the ones in dita-check.json. Without a config file the root is the repository the first map is
// in, or the map's own folder.

import { existsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isPathInside } from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';
import type { Config, MapEntry } from './config';
import { findRoot, samePath } from 'dita-project';

export interface ScopeArgs {
  /** What may be read and written; relative to the working folder. Default: the config's root, or the repository of the first map. */
  root?: string;
  /** The maps to start from; relative to the working folder. Default: the config's maps. */
  maps?: string[];
  /** A DITAVAL applied to every map of this run; relative to the working folder. Default: the config's, map by map. */
  ditaval?: string;
  /** The root is one `fitRoot` worked out, not one the caller named: it is still only a guess. Default: false. */
  rootGuessed?: boolean;
}

/** A path the config file names, and the key it is under. */
export interface ConfigPath {
  key: string;
  /** Absolute. */
  path: string;
}

export interface Scope {
  /** Absolute. */
  root: string;
  /** Absolute paths. */
  entries: MapEntry[];
  /**
   * True when nothing named the root and there is no repository at it, so it is only the folder of the first map.
   * Such a root is often too narrow (maps/ beside topics/), and a tool says so when it had to leave files out.
   */
  rootGuessed: boolean;
  /** The config file the run read, and every path in it, whether or not this tool uses it. */
  config?: { file: string; paths: ConfigPath[] };
}

function configPaths(config: Config): ConfigPath[] {
  const paths: ConfigPath[] = [];
  config.maps?.forEach((m, i) => {
    paths.push({ key: `maps[${i}]`, path: m.map });
    if (m.ditaval !== undefined) paths.push({ key: `maps[${i}].ditaval`, path: m.ditaval });
  });
  if (config.baseline !== undefined) paths.push({ key: 'baseline', path: config.baseline });
  config.orphansIgnore?.forEach((p, i) => paths.push({ key: `orphans.ignore[${i}]`, path: p }));
  config.terms?.forEach((p, i) => paths.push({ key: `terms[${i}]`, path: p }));
  return paths;
}

const file = (path: string, given: string): void => {
  if (!existsSync(path)) throw new Error(`${given}: no such file`);
  if (statSync(path).isDirectory()) throw new Error(`${given}: a folder, not a file: name a .ditamap or .bookmap in it`);
  if (!statSync(path).isFile()) throw new Error(`${given}: not a file`);
};

/**
 * `caseSensitive` is whether the file system tells `A.ditamap` from `a.ditamap`; it decides whether a map named on the
 * command line is the one the config lists. Default: the file system this runs on.
 */
export function resolveScope(args: ScopeArgs, config: Config | undefined, cwd: string, caseSensitive: boolean = nodePlatform.path.caseSensitive): Scope {
  let root = args.root !== undefined ? resolve(cwd, args.root) : config?.root;
  if (root !== undefined) {
    if (!existsSync(root)) throw new Error(`${root}: no such folder`);
    if (!statSync(root).isDirectory()) throw new Error(`${root}: the root is not a folder`);
  }

  // A map the config lists too keeps the DITAVAL the config gives it: naming the map is not asking for it
  // unfiltered, and the repair would otherwise be about different content than the check.
  const configured = config?.maps ?? [];
  const entries: MapEntry[] =
    args.maps !== undefined && args.maps.length > 0
      ? args.maps.map((map): MapEntry => {
          const abs = resolve(cwd, map);
          const known = configured.find((c) => samePath(c.map, abs, caseSensitive));
          return known?.ditaval === undefined ? { map: abs } : { map: abs, ditaval: known.ditaval };
        })
      : configured.map((entry) => ({ ...entry }));
  if (entries.length === 0) {
    throw new Error('no map: name the .ditamap or .bookmap to start from with --map, or list the maps in dita-check.json');
  }
  const named = root !== undefined;
  if (root === undefined) root = findRoot(entries[0].map);
  const rootGuessed = args.rootGuessed === true || (!named && !existsSync(join(root, '.git')));

  if (args.ditaval !== undefined) {
    const ditaval = resolve(cwd, args.ditaval);
    for (const entry of entries) entry.ditaval = ditaval;
  }

  for (const entry of entries) {
    file(entry.map, entry.map);
    if (!isPathInside(root, entry.map)) throw new Error(`${entry.map} is outside the root ${root}`);
    if (entry.ditaval !== undefined) {
      file(entry.ditaval, entry.ditaval);
      if (!isPathInside(root, entry.ditaval)) throw new Error(`${entry.ditaval} is outside the root ${root}`);
    }
  }
  return config === undefined ? { root, entries, rootGuessed } : { root, entries, rootGuessed, config: { file: config.file, paths: configPaths(config) } };
}
