// A baseline lets a project that already has issues fail a build only on new ones.
//
// What makes a finding "the same" as one in the baseline is its file, its category and its message, not its
// line: a line number changes whenever someone edits above the finding, and a baseline that keyed on it would
// call every old issue new after the first unrelated edit. Severity is left out as well, so that a core that
// reclassifies a check does not make every old finding new at once. The same finding can occur several times in
// a file; the baseline keeps a count, and only the occurrences beyond it are new.
//
// The file lists entries sorted by character code and holds no line numbers, so that regenerating it after an
// unrelated edit changes nothing, and a real change shows in a code review as one line per entry.

import { MESSAGE_TEMPLATES } from '@dita-viewer/core';
import { readFileSync } from 'node:fs';
import type { Finding } from './check';
import { byCode } from './order';

export const BASELINE_VERSION = 1;

export interface BaselineEntry {
  file: string;
  category: string;
  message: string;
  /** How often the finding occurs, at least 1. */
  count: number;
}

export interface Baseline {
  version: typeof BASELINE_VERSION;
  findings: BaselineEntry[];
}

/** The baseline file is wrong or missing. The message starts with its path. */
export class BaselineError extends Error {}

const keyOf = (e: { file: string; category: string; message: string }): string => JSON.stringify([e.file, e.category, e.message]);

// Core 1.9.0 words an unreferenced link differently when the DITAVAL removed its target. It is the same finding a
// baseline recorded before, so the two wordings are matched as one.
const NOT_IN_MAP = MESSAGE_TEMPLATES['ref.linkNotInMap'].split('{0}')[0];
const FILTERED_OUT = MESSAGE_TEMPLATES['ref.linkFiltered'].split('{0}')[0];

const matchKeyOf = (e: { file: string; category: string; message: string }): string =>
  e.category === 'unreferenced-link' && e.message.startsWith(FILTERED_OUT)
    ? keyOf({ ...e, message: NOT_IN_MAP + e.message.slice(FILTERED_OUT.length) })
    : keyOf(e);

export function createBaseline(findings: readonly Finding[]): Baseline {
  const counts = new Map<string, BaselineEntry>();
  for (const f of findings) {
    const key = keyOf(f);
    const entry = counts.get(key);
    if (entry) entry.count++;
    else counts.set(key, { file: f.file, category: f.category, message: f.message, count: 1 });
  }
  const entries = [...counts.values()].sort((a, b) => byCode(a.file, b.file) || byCode(a.category, b.category) || byCode(a.message, b.message));
  return { version: BASELINE_VERSION, findings: entries };
}

export function serializeBaseline(baseline: Baseline): string {
  // One entry per line keeps a diff readable; the rest of the structure is small.
  const lines = baseline.findings.map((e) => `    ${JSON.stringify({ file: e.file, category: e.category, message: e.message, count: e.count })}`);
  const list = lines.length === 0 ? '[]' : `[\n${lines.join(',\n')}\n  ]`;
  return `{\n  "version": ${baseline.version},\n  "findings": ${list}\n}\n`;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function parseBaseline(text: string, file: string): Baseline {
  const fail = (message: string): never => {
    throw new BaselineError(`${file}: ${message}`);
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
    if (key !== 'version' && key !== 'findings') fail(`unknown key "${key}"`);
  }
  if (data.version !== BASELINE_VERSION) {
    fail(`version ${JSON.stringify(data.version)} is not one this dita-check reads; it reads version ${BASELINE_VERSION}`);
  }
  if (!Array.isArray(data.findings)) return fail('findings must be a list');

  const seen = new Set<string>();
  const entries = (data.findings as unknown[]).map((raw, i): BaselineEntry => {
    const where = `findings[${i}]`;
    if (!isObject(raw)) return fail(`${where} must be an object`);
    for (const key of Object.keys(raw)) {
      if (!['file', 'category', 'message', 'count'].includes(key)) fail(`${where}: unknown key "${key}"`);
    }
    for (const key of ['file', 'category', 'message'] as const) {
      if (typeof raw[key] !== 'string') fail(`${where}.${key} must be a string`);
    }
    if (typeof raw.count !== 'number' || !Number.isInteger(raw.count) || raw.count < 1) fail(`${where}.count must be a whole number, 1 or more`);
    const entry = { file: raw.file as string, category: raw.category as string, message: raw.message as string, count: raw.count as number };
    const key = keyOf(entry);
    if (seen.has(key)) fail(`${where} lists the same finding twice`);
    seen.add(key);
    return entry;
  });
  return { version: BASELINE_VERSION, findings: entries };
}

export function loadBaseline(file: string): Baseline {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (err) {
    throw new BaselineError(`${file}: ${err instanceof Error ? err.message : String(err)}`);
  }
  return parseBaseline(text, file);
}

export interface Applied {
  /** What is not in the baseline, in the order it came in. */
  fresh: Finding[];
  /** How many findings the baseline covered. */
  known: number;
  /** How many occurrences the baseline lists that no longer occur. */
  stale: number;
}

/**
 * The findings the baseline does not cover. When a finding occurs more often than the baseline says, the
 * occurrences on the later lines are the new ones: code tends to be added below what was there.
 */
export function applyBaseline(findings: readonly Finding[], baseline: Baseline): Applied {
  const allowed = new Map<string, number>();
  for (const e of baseline.findings) allowed.set(matchKeyOf(e), (allowed.get(matchKeyOf(e)) ?? 0) + e.count);
  const byKey = new Map<string, Finding[]>();
  for (const f of findings) {
    const key = matchKeyOf(f);
    const group = byKey.get(key);
    if (group) group.push(f);
    else byKey.set(key, [f]);
  }

  const fresh = new Set<Finding>();
  let stale = 0;
  for (const [key, count] of allowed) {
    if (!byKey.has(key)) stale += count;
  }
  for (const [key, group] of byKey) {
    const covered = allowed.get(key) ?? 0;
    const ordered = [...group].sort((a, b) => a.line - b.line);
    for (const f of ordered.slice(covered)) fresh.add(f);
    if (covered > group.length) stale += covered - group.length;
  }
  return { fresh: findings.filter((f) => fresh.has(f)), known: findings.length - fresh.size, stale };
}
