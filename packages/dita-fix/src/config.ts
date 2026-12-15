// dita-check.json, as dita-fix reads it: the project's root and its maps (each with a DITAVAL of its own when it
// needs one). The file belongs to dita-check; reading it here is what makes the check, the agent's questions and
// the repair look at one project instead of three definitions of it.
//
// A key the file does not know is an error, as it is for dita-check. The values that only dita-check uses
// ("failOn", "baseline", "checks", "orphans") are checked for their shape and not used; the names of the checks
// are not compared with core's list, so a typo there is for `dita-check` to report.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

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
}

const TOP_LEVEL_KEYS = ['root', 'failOn', 'baseline', 'maps', 'checks', 'orphans'];
const MAP_KEYS = ['map', 'ditaval'];
const FAIL_ON_VALUES = ['error', 'warning'];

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
    data = JSON.parse(text);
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
  if (data.checks !== undefined && !isObject(data.checks)) fail('checks must be an object');
  if (data.orphans !== undefined && typeof data.orphans !== 'boolean' && !isObject(data.orphans)) {
    fail('orphans must be true, false or an object with "ignore"');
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
