// dita-check.json, as dita-fix reads it: the project's root and its maps (each with a DITAVAL of its own when it
// needs one). The file belongs to dita-check; reading it here is what makes the check, the agent's questions and
// the repair look at one project instead of three definitions of it.
//
// The file is read as strictly as dita-check reads it: a key or a check name it does not know is an error and not
// ignored, because a typo would otherwise leave a check on that someone meant to turn off, or the other way round,
// and nothing would say so. The values that only dita-check uses ("failOn", "baseline", "checks", "profiling",
// "orphans", "terms") are checked and not used except that a rename warns when the config names the moved path.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { CHECK_IDS } from '@dita-viewer/core';

export const CONFIG_FILE_NAME = 'dita-check.json';

/** The file is wrong. The message starts with its path and names the key. */
export class ConfigError extends Error {}

export interface MapEntry {
  /** Absolute. */
  map: string;
  /** Absolute. */
  ditaval?: string;
}

export interface Config {
  /** Absolute. */
  file: string;
  /** Absolute. */
  root?: string;
  maps?: MapEntry[];
  /** Absolute. Not used by dita-fix; kept so that a rename can say when it moves a file the config names. */
  baseline?: string;
  /** Absolute. As above. */
  orphansIgnore?: string[];
  /** Absolute. As above. */
  terms?: string[];
}

const TOP_LEVEL_KEYS = ['root', 'failOn', 'baseline', 'maps', 'checks', 'profiling', 'orphans', 'terms'];
const MAP_KEYS = ['map', 'ditaval'];
const ORPHAN_KEYS = ['ignore'];
const PROFILING_KEYS = ['attributes', 'singleValue'];
const FAIL_ON_VALUES = ['error', 'warning'];

/** The checks a config may switch: core's list less `useDitaval` and `includeRemote`, as dita-check and dita-mcp take them. */
const CHECK_FLAGS: readonly string[] = CHECK_IDS.filter((id) => id !== 'useDitaval' && id !== 'includeRemote');

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** `<dir>/dita-check.json` if there is one. It is looked for in that folder only. */
export function findConfig(dir: string): string | undefined {
  const file = join(dir, CONFIG_FILE_NAME);
  return existsSync(file) ? file : undefined;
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
  if (data.checks !== undefined) {
    if (!isObject(data.checks)) fail('checks must be an object');
    for (const [name, value] of Object.entries(data.checks as Record<string, unknown>)) {
      if (name === 'useDitaval') fail('checks.useDitaval cannot be set: a DITAVAL is applied when a map names one');
      // Accepted in 0.3.0 and before, where it did nothing. `false` says what is true, so it may stay.
      if (name === 'includeRemote') {
        if (value === false) continue;
        fail('checks.includeRemote: web links are not tested; remove this line');
      }
      if (!CHECK_FLAGS.includes(name)) fail(`unknown check "${name}" (known: ${CHECK_FLAGS.join(', ')})`);
      if (typeof value !== 'boolean') fail(`checks.${name} must be true or false`);
    }
  }

  // Not used here, but a file that dita-check refuses must not be accepted: the tools read one project.
  if (data.profiling !== undefined) {
    const profiling = data.profiling;
    if (!isObject(profiling)) return fail('profiling must be an object');
    for (const key of Object.keys(profiling)) {
      if (!PROFILING_KEYS.includes(key)) fail(`profiling: unknown key "${key}" (known: ${PROFILING_KEYS.join(', ')})`);
    }
    if (profiling.attributes !== undefined) {
      if (!isObject(profiling.attributes)) return fail('profiling.attributes must be an object of attribute names to lists of values');
      for (const [name, values] of Object.entries(profiling.attributes)) {
        if (name === '') fail('profiling.attributes: an attribute name must not be empty');
        if (!Array.isArray(values) || values.some((v) => typeof v !== 'string')) fail(`profiling.attributes.${name} must be a list of strings`);
      }
    }
    const singleValue = profiling.singleValue;
    if (singleValue !== undefined && (!Array.isArray(singleValue) || singleValue.some((v) => typeof v !== 'string' || v === ''))) {
      fail('profiling.singleValue must be a list of attribute names');
    }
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

  if (data.maps !== undefined) {
    if (!Array.isArray(data.maps)) fail('maps must be a list');
    const list = data.maps as unknown[];
    if (list.length === 0) fail('maps is empty; leave it out to name the maps on the command line');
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
  return config;
}
