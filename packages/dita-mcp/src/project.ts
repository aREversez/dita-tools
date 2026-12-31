// Where one call looks: the root it may read and the maps it starts from. A call that names neither takes the
// project's dita-check.json, so an agent and the CI job ask about the same maps. Without that file the root is
// the repository the first map is in, or the working folder when no map is named yet.

import { existsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isPathInside } from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';
import type { MapEntry } from './check';
import type { Config } from './config';
import { findRoot, samePath } from 'dita-project';

export interface ScopeArgs {
  /** What may be read; relative to the working folder. Default: the config's root, or the repository of the first map. */
  root?: string;
  /** The maps to start from; relative to the root. Default: the config's maps. */
  maps?: string[];
  /** A DITAVAL applied to every map of this call; relative to the root. Default: the config's, map by map. */
  ditaval?: string;
  /** Set by `fitRoot` when it widened a root nothing named: the root it hands back is then still a guess. */
  rootGuessed?: boolean;
  /** Set by the server when config discovery found several subproject configs instead of one, to name them in the error. */
  configCandidates?: string[];
}

export interface Scope {
  /** Absolute. */
  root: string;
  /** Absolute paths. */
  entries: MapEntry[];
  /** True when nothing named the root and no repository is at it, so it is only the folder of the first map (or a widening of it). */
  rootGuessed: boolean;
}

const file = (path: string, given: string): void => {
  if (!existsSync(path)) throw new Error(`${given}: no such file`);
  if (statSync(path).isDirectory()) throw new Error(`${given}: a folder, not a file: name a .ditamap or .bookmap in it`);
  if (!statSync(path).isFile()) throw new Error(`${given}: not a file`);
};

export function resolveScope(args: ScopeArgs, config: Config | undefined, cwd: string): Scope {
  let root = args.root !== undefined ? resolve(cwd, args.root) : config?.root;
  if (root !== undefined) {
    if (!existsSync(root)) throw new Error(`${root}: no such folder`);
    if (!statSync(root).isDirectory()) throw new Error(`${root}: the root is not a folder`);
  }

  // A map named in the call is relative to the root; the maps of the config are absolute already. A map that the
  // config lists too keeps the DITAVAL the config gives it: naming the map is not asking for it unfiltered, and the
  // check of a CI job and the answer of an agent would otherwise be about different content.
  const configured = config?.maps ?? [];
  const entries: MapEntry[] =
    args.maps !== undefined && args.maps.length > 0
      ? args.maps.map((map): MapEntry => {
          const abs = root === undefined ? resolve(cwd, map) : resolve(root, map);
          const known = configured.find((c) => samePath(c.map, abs, nodePlatform.path.caseSensitive));
          return known?.ditaval === undefined ? { map: abs } : { map: abs, ditaval: known.ditaval };
        })
      : configured.map((entry) => ({ ...entry }));
  if (entries.length === 0) {
    const below =
      args.configCandidates === undefined || args.configCandidates.length === 0
        ? ''
        : `. Found dita-check.json files in subfolders of the root: ${args.configCandidates.join(', ')}; name one of their maps or set "root" to that project folder`;
    throw new Error(
      `no map: find the .ditamap and .bookmap files of the project and name the top-level one in "maps" by its absolute path, or start the server with --map${below}`,
    );
  }
  const named = root !== undefined;
  if (root === undefined) root = findRoot(entries[0].map);
  const rootGuessed = args.rootGuessed === true || (!named && !existsSync(join(root, '.git')));

  if (args.ditaval !== undefined) {
    const ditaval = resolve(root, args.ditaval);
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
  return { root, entries, rootGuessed };
}
