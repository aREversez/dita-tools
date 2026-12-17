// A small DITA project in a folder of its own, because these tests write, and the crawl a tool would hand in.

import { analysisHostFromFileSystem, crawlMaps, setReadRoots } from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';
import { enforceRoots, exactCase, rootNote } from 'dita-project';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { RefactorScope, RefactorTools } from '../src';

const created: string[] = [];

export const MAP_HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE map PUBLIC "-//OASIS//DTD DITA Map//EN" "map.dtd">\n';
export const TOPIC_HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE topic PUBLIC "-//OASIS//DTD DITA Topic//EN" "topic.dtd">\n';

export const map = (...refs: string[]): string => `${MAP_HEAD}<map><title>Guide</title>\n${refs.map((r) => `  <topicref href="${r}"/>`).join('\n')}\n</map>\n`;
export const topic = (id: string, body = ''): string => `${TOPIC_HEAD}<topic id="${id}"><title>${id}</title><body><p>${body}</p></body></topic>\n`;

/** Writes `files` (relative path to text) into a new folder and returns it, spelled as the disk spells it. */
export function project(files: Record<string, string>): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dita-refactor-')));
  created.push(dir);
  for (const [path, text] of Object.entries(files)) {
    const full = join(dir, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, text);
  }
  return dir;
}

export const read = (dir: string, path: string): string => readFileSync(join(dir, path), 'utf8');

/** A symbolic link, or false where this system does not let the test make one (Windows without the privilege). */
export function link(target: string, path: string): boolean {
  try {
    symlinkSync(target, path, 'junction');
    return true;
  } catch {
    return false;
  }
}

export interface TestScope extends RefactorScope {
  rootGuessed: boolean;
}

export function scopeOf(dir: string, mapFile = 'guide.ditamap', rootGuessed = false): TestScope {
  return { root: dir, entries: [{ map: join(dir, mapFile) }], rootGuessed };
}

/** What a tool hands in: one crawl under the read boundary, and a root warning of its own words. */
export const tools: RefactorTools<TestScope> = {
  async crawlProject(scope) {
    const boundary = enforceRoots(exactCase(analysisHostFromFileSystem(nodePlatform), scope.root), [scope.root]);
    setReadRoots([scope.root]);
    try {
      const crawl = await crawlMaps(
        scope.entries.map((e) => e.map),
        boundary.host,
        {},
      );
      return { crawl, host: boundary.host, refused: boundary.refused() };
    } finally {
      setReadRoots(undefined);
    }
  },
  rootNote: (scope, refused) => rootNote(scope, refused, 'so the test tool says to pass a root'),
};

after(() => {
  for (const dir of created) rmSync(dir, { recursive: true, force: true });
});
