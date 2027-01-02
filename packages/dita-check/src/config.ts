// dita-check.json: what a project fixes once so that CI and every colleague run the same check.
//
//   {
//     "root": "..",                                   // what may be read; default: the repository
//     "failOn": "warning",                            // "error" (default) or "warning"
//     "baseline": "dita-check-baseline.json",         // fail only on findings not in this file
//     "maps": [ "docs/guide.ditamap",                 // a path, or a map with a DITAVAL of its own
//               { "map": "docs/admin.ditamap", "ditaval": "docs/admin.ditaval" } ],
//     "checks": { "reportUnreferencedLinks": false }, // switch checks on or off, by core's names
//     "profiling": { "attributes": { "audience": ["admin", "user"] }, "singleValue": ["platform"] },
//     "orphans": { "ignore": ["templates"] },         // report .dita files no map reaches; true for no exceptions
//     "terms": ["terms.json"]                         // check forbidden terms: a path, or a list of paths
//   }
//
// Paths are relative to the folder of the file. The file is read strictly: a key or a check name it does not
// know is an error and not ignored, because a typo would otherwise leave a check on that someone meant to
// turn off, or the other way round, and nothing would say so.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { ProfilingPreferences } from '@dita-viewer/core';
import { CHECK_FLAGS, isCheckFlag, type ChecksOverride, type MapEntry } from './check';
import { isFailOn, type FailOn } from './exitCodes';
import type { OrphanOptions } from './orphans';

export const CONFIG_FILE_NAME = 'dita-check.json';

/** The file is wrong. The message starts with its path and names the key. */
export class ConfigError extends Error {}

export interface Config {
  /** Absolute. */
  file: string;
  /** Absolute. */
  root?: string;
  failOn?: FailOn;
  /** Absolute. */
  baseline?: string;
  /** Absolute paths. */
  maps?: MapEntry[];
  checks?: ChecksOverride;
  /** The profiling attributes and values the project allows, and the attributes that may carry only one value. */
  profiling?: ProfilingPreferences;
  /** Absolute paths in `ignore`. Not set: orphans are not looked for. */
  orphans?: OrphanOptions;
  /** Absolute paths to the term files. Not set: no terminology check. */
  terms?: string[];
}

const TOP_LEVEL_KEYS = ['root', 'failOn', 'baseline', 'maps', 'checks', 'profiling', 'orphans', 'terms'];
const MAP_KEYS = ['map', 'ditaval'];
const ORPHAN_KEYS = ['ignore'];
const PROFILING_KEYS = ['attributes', 'singleValue'];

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

  if (data.failOn !== undefined) {
    if (typeof data.failOn !== 'string' || !isFailOn(data.failOn)) fail('failOn must be "error" or "warning"');
    config.failOn = data.failOn as FailOn;
  }

  if (data.baseline !== undefined) config.baseline = path(data.baseline, 'baseline');

  if (data.maps !== undefined) {
    if (!Array.isArray(data.maps)) fail('maps must be a list');
    const list = data.maps as unknown[];
    if (list.length === 0) fail('maps is empty; leave it out to take the maps from the command line');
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

  if (data.orphans !== undefined) {
    if (typeof data.orphans === 'boolean') {
      if (data.orphans) config.orphans = { ignore: [] };
    } else if (isObject(data.orphans)) {
      for (const key of Object.keys(data.orphans)) {
        if (!ORPHAN_KEYS.includes(key)) fail(`orphans: unknown key "${key}" (known: ${ORPHAN_KEYS.join(', ')})`);
      }
      const ignore = data.orphans.ignore;
      if (ignore !== undefined && !Array.isArray(ignore)) fail('orphans.ignore must be a list of paths');
      config.orphans = { ignore: ((ignore ?? []) as unknown[]).map((p, i) => path(p, `orphans.ignore[${i}]`)) };
    } else {
      fail('orphans must be true, false or an object with "ignore"');
    }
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
