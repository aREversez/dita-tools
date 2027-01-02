// dita-check.json, as dita-mcp reads it: the project's root, its maps (each with a DITAVAL of its own when it
// needs one) and the checks to switch on or off. The file belongs to dita-check, and it is what makes an AI
// asking questions and a CI job look at one project instead of two definitions of it.
//
// It is read the same way dita-check reads it: strictly, so a key or a check name it does not know is an error
// and not ignored, because a typo would otherwise leave a check on that someone meant to turn off. "failOn",
// "baseline" is read only by a rename; "orphans" and "terms" are dita-check's alone, accepted and checked for
// their shape. "profiling" is the project's profiling preferences, which the check and the diagnostics compare
// documents against.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { isPathInside, type ProfilingPreferences } from '@dita-viewer/core';
import { findRoot } from 'dita-project';
import { CHECK_FLAGS, isCheckFlag, type ChecksOverride, type MapEntry } from './check';
import { byCode } from './order';

export const CONFIG_FILE_NAME = 'dita-check.json';

/** The file is wrong. The message starts with its path and names the key. */
export class ConfigError extends Error {}

export interface Config {
  /** Absolute. */
  file: string;
  /** Absolute. */
  root?: string;
  /** Absolute paths. */
  maps?: MapEntry[];
  checks?: ChecksOverride;
  /** The profiling attributes and values the project allows, and the attributes that may carry only one value. */
  profiling?: ProfilingPreferences;
  /** Absolute. Only read by a rename, to say which of its entries the rename leaves behind. */
  baseline?: string;
  /** Absolute. Not used by dita-mcp; kept so that a rename can say when it moves a file the config names. */
  orphansIgnore?: string[];
  /** Absolute. As above. */
  terms?: string[];
}

const TOP_LEVEL_KEYS = ['root', 'failOn', 'baseline', 'maps', 'checks', 'profiling', 'orphans', 'terms'];
const MAP_KEYS = ['map', 'ditaval'];
const ORPHAN_KEYS = ['ignore'];
const PROFILING_KEYS = ['attributes', 'singleValue'];
const FAIL_ON_VALUES = ['error', 'warning'];

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** `<dir>/dita-check.json` if there is one. It is looked for in that folder only. */
export function findConfig(dir: string): string | undefined {
  const file = join(dir, CONFIG_FILE_NAME);
  return existsSync(file) ? file : undefined;
}

/** What discovery found: one config to use, or the configs of several subprojects that made the choice ambiguous. */
export interface ConfigDiscovery {
  config?: Config;
  /** Absolute paths of the configs found below the root when there was more than one. */
  candidates?: string[];
}

/** How many folder levels below the root a subproject config is looked for. */
const MAX_SUBPROJECT_DEPTH = 3;

/** Folders never descended into when looking for a subproject config. */
const SKIP_DOWNWARD = new Set(['node_modules']);

/** The nearest config of each branch below `top`, up to `MAX_SUBPROJECT_DEPTH` levels, inside `ceiling`. */
function findConfigsBelow(top: string, ceiling: string | undefined): string[] {
  const found: string[] = [];
  let level = [top];
  for (let depth = 1; depth <= MAX_SUBPROJECT_DEPTH && level.length > 0; depth++) {
    const next: string[] = [];
    for (const dir of level) {
      let entries;
      try {
        entries = readdirSync(dir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        if (entry.name.startsWith('.') || SKIP_DOWNWARD.has(entry.name)) continue;
        const child = join(dir, entry.name);
        if (ceiling !== undefined && !isPathInside(ceiling, child)) continue;
        const file = findConfig(child);
        if (file !== undefined) found.push(file);
        else next.push(child);
      }
    }
    level = next;
  }
  return found.sort(byCode);
}

/**
 * The config of the project a call is about, for a server that was started without one: the nearest
 * dita-check.json from the folder of the first map up to the root, which is the one the call names, else the
 * repository of that map (its folder outside a repository). Both paths are absolute. Nothing outside `ceiling`
 * is read.
 *
 * When no map is named and no config lies at or above the root (an aggregation folder holding the projects in
 * subfolders), the folders below the root are searched to a bounded depth. One config there is adopted; several
 * are returned as `candidates` and none is used, so the caller can list them in its error.
 */
export function discoverConfig(root: string | undefined, map: string | undefined, ceiling: string | undefined): ConfigDiscovery {
  const top = root ?? (map === undefined ? undefined : findRoot(map));
  if (top === undefined) return {};
  let dir = map !== undefined && isPathInside(top, map) ? dirname(map) : top;
  for (;;) {
    if (ceiling === undefined || isPathInside(ceiling, dir)) {
      const file = findConfig(dir);
      if (file !== undefined) return { config: loadConfig(file) };
    }
    const parent = dirname(dir);
    if (parent === dir || !isPathInside(top, parent)) break;
    dir = parent;
  }
  if (map !== undefined) return {};
  const below = findConfigsBelow(top, ceiling);
  if (below.length === 1) return { config: loadConfig(below[0]) };
  if (below.length > 1) return { candidates: below };
  return {};
}

export function loadConfig(file: string): Config {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (err) {
    throw new ConfigError(`${file}: ${err instanceof Error ? err.message : String(err)}`);
  }
  return parseConfig(text, file);
}

export function parseConfig(text: string, file: string): Config {
  const abs = resolve(file);
  const fail = (message: string): never => {
    throw new ConfigError(`${abs}: ${message}`);
  };
  const base = dirname(abs);
  const path = (value: unknown, where: string): string => {
    if (typeof value !== 'string' || value === '') return fail(`${where} must be a path, as a string`);
    return resolve(base, value);
  };

  let data: unknown;
  try {
    // A byte order mark (PowerShell 5 and older editors write one) is not part of the JSON, and `JSON.parse` refuses it.
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (err) {
    return fail(`not valid JSON (${err instanceof Error ? err.message : String(err)})`);
  }
  if (!isObject(data)) return fail('must be an object');
  for (const key of Object.keys(data)) {
    if (!TOP_LEVEL_KEYS.includes(key)) fail(`unknown key "${key}" (known: ${TOP_LEVEL_KEYS.join(', ')})`);
  }

  const config: Config = { file: abs };

  if (data.root !== undefined) config.root = path(data.root, 'root');

  if (data.failOn !== undefined && (typeof data.failOn !== 'string' || !FAIL_ON_VALUES.includes(data.failOn))) {
    fail('failOn must be "error" or "warning"');
  }

  if (data.baseline !== undefined && (typeof data.baseline !== 'string' || data.baseline === '')) {
    fail('baseline must be a path, as a string');
  }
  if (data.baseline !== undefined) config.baseline = path(data.baseline, 'baseline');

  if (data.maps !== undefined) {
    if (!Array.isArray(data.maps)) fail('maps must be a list');
    const list = data.maps as unknown[];
    if (list.length === 0) fail('maps is empty; leave it out to name the maps in a tool call');
    config.maps = list.map((entry, i): MapEntry => {
      const where = `maps[${i}]`;
      if (typeof entry === 'string') return { map: path(entry, where) };
      if (!isObject(entry)) return fail(`${where} must be a path or an object with a "map"`);
      for (const key of Object.keys(entry)) {
        if (!MAP_KEYS.includes(key)) fail(`${where}: unknown key "${key}" (known: ${MAP_KEYS.join(', ')})`);
      }
      if (entry.map === undefined) fail(`${where}.map is missing`);
      const out: MapEntry = { map: path(entry.map, `${where}.map`) };
      if (entry.ditaval !== undefined) out.ditaval = path(entry.ditaval, `${where}.ditaval`);
      return out;
    });
  }

  if (data.checks !== undefined) {
    if (!isObject(data.checks)) fail('checks must be an object');
    const checks: ChecksOverride = {};
    for (const [name, value] of Object.entries(data.checks as Record<string, unknown>)) {
      if (name === 'useDitaval') fail('checks.useDitaval cannot be set: a DITAVAL is applied when a map names one');
      // Accepted in 0.3.0 and before, where it did nothing. `false` says what is true, so it may stay.
      if (name === 'includeRemote') {
        if (value === false) continue;
        fail('checks.includeRemote: web links are not tested; remove this line');
      }
      if (!isCheckFlag(name)) fail(`unknown check "${name}" (known: ${CHECK_FLAGS.join(', ')})`);
      if (typeof value !== 'boolean') fail(`checks.${name} must be true or false`);
      checks[name as keyof ChecksOverride] = value as boolean;
    }
    config.checks = checks;
  }

  if (data.profiling !== undefined) {
    const profiling = data.profiling;
    if (!isObject(profiling)) return fail('profiling must be an object');
    for (const key of Object.keys(profiling)) {
      if (!PROFILING_KEYS.includes(key)) fail(`profiling: unknown key "${key}" (known: ${PROFILING_KEYS.join(', ')})`);
    }
    const attributes: Record<string, string[]> = {};
    if (profiling.attributes !== undefined) {
      if (!isObject(profiling.attributes)) return fail('profiling.attributes must be an object of attribute names to lists of values');
      for (const [name, values] of Object.entries(profiling.attributes)) {
        if (name === '') fail('profiling.attributes: an attribute name must not be empty');
        if (!Array.isArray(values) || values.some((v) => typeof v !== 'string')) fail(`profiling.attributes.${name} must be a list of strings`);
        attributes[name] = values as string[];
      }
    }
    const singleValue = profiling.singleValue;
    if (singleValue !== undefined && (!Array.isArray(singleValue) || singleValue.some((v) => typeof v !== 'string' || v === ''))) {
      fail('profiling.singleValue must be a list of attribute names');
    }
    config.profiling = { attributes, singleValue: (singleValue ?? []) as string[] };
  }

  // Not used here, but a file that dita-check refuses must not be accepted: the two read one project.
  if (data.orphans !== undefined && typeof data.orphans !== 'boolean') {
    const orphans = data.orphans;
    if (!isObject(orphans)) return fail('orphans must be true, false or an object with "ignore"');
    for (const key of Object.keys(orphans)) {
      if (!ORPHAN_KEYS.includes(key)) fail(`orphans: unknown key "${key}" (known: ${ORPHAN_KEYS.join(', ')})`);
    }
    const ignore = orphans.ignore;
    if (ignore !== undefined && (!Array.isArray(ignore) || ignore.some((p) => typeof p !== 'string' || p === ''))) {
      fail('orphans.ignore must be a list of paths');
    }
    if (Array.isArray(ignore)) config.orphansIgnore = (ignore as string[]).map((p, i) => path(p, `orphans.ignore[${i}]`));
  }

  if (data.terms !== undefined) {
    const terms = data.terms;
    if (typeof terms === 'string') {
      config.terms = [path(terms, 'terms')];
    } else if (Array.isArray(terms)) {
      if (terms.length === 0) fail('terms is empty; leave it out to skip the terminology check');
      config.terms = terms.map((p, i) => path(p, `terms[${i}]`));
    } else {
      fail('terms must be a path, or a list of paths');
    }
  }
  return config;
}
