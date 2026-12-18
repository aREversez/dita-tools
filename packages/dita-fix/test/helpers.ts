// A small DITA project in a folder of its own, because these tests write.

import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { resolveScope, type Scope } from '../src/scope';

const created: string[] = [];

export const MAP_HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE map PUBLIC "-//OASIS//DTD DITA Map//EN" "map.dtd">\n';
export const TOPIC_HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE topic PUBLIC "-//OASIS//DTD DITA Topic//EN" "topic.dtd">\n';

export const map = (...refs: string[]): string => `${MAP_HEAD}<map><title>Guide</title>\n${refs.map((r) => `  <topicref href="${r}"/>`).join('\n')}\n</map>\n`;
export const topic = (id: string, body = ''): string => `${TOPIC_HEAD}<topic id="${id}"><title>${id}</title><body><p>${body}</p></body></topic>\n`;

/** Writes `files` (relative path to text) into a new folder and returns it. */
export function project(files: Record<string, string>): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dita-fix-')));
  created.push(dir);
  for (const [path, text] of Object.entries(files)) {
    const full = join(dir, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, text);
  }
  return dir;
}

export const read = (dir: string, path: string): string => readFileSync(join(dir, path), 'utf8');

export function scopeOf(dir: string, map = 'guide.ditamap'): Scope {
  return resolveScope({ root: dir, maps: [join(dir, map)] }, undefined, dir);
}

after(() => {
  for (const dir of created) rmSync(dir, { recursive: true, force: true });
});
