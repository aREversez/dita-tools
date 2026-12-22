// Two small DITA projects, an English and a Chinese one, in a folder of their own, because these tests write.

import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const created: string[] = [];

export const MAP_HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE map PUBLIC "-//OASIS//DTD DITA Map//EN" "map.dtd">\n';
export const TOPIC_HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE topic PUBLIC "-//OASIS//DTD DITA Topic//EN" "topic.dtd">\n';

export const map = (...refs: string[]): string => `${MAP_HEAD}<map><title>Guide</title>\n${refs.map((r) => `  <topicref href="${r}"/>`).join('\n')}\n</map>\n`;
export const topic = (id: string, title: string, body: string): string => `${TOPIC_HEAD}<topic id="${id}"><title>${title}</title><body>${body}</body></topic>\n`;

/** Writes `files` (relative path to text) into a new folder and returns it. */
export function project(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'dita-corpus-'));
  created.push(dir);
  for (const [path, text] of Object.entries(files)) {
    const full = join(dir, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, text);
  }
  return dir;
}

export const read = (dir: string, path: string): string => readFileSync(join(dir, path), 'utf8');

/** Every file under a folder, relative, sorted: what a run left behind. */
export function tree(dir: string, sub = ''): string[] {
  const found: string[] = [];
  for (const name of readdirSync(join(dir, sub)).sort()) {
    const rel = sub === '' ? name : `${sub}/${name}`;
    if (statSync(join(dir, rel)).isDirectory()) found.push(...tree(dir, rel));
    else found.push(rel);
  }
  return found;
}

/** The English and the Chinese version of a small guide: one topic with an id on its first paragraph, one that is English only. */
export function guide(extra: Record<string, string> = {}): string {
  return project({
    'en/guide.ditamap': map('topics/a.dita', 'topics/b.dita'),
    'en/topics/a.dita': topic('a', 'Install', '<p id="intro">Run the installer.</p><p>Restart the computer.</p>'),
    'en/topics/b.dita': topic('b', 'Only in English', '<p>Not translated yet.</p>'),
    'zh/guide.ditamap': map('topics/a.dita'),
    'zh/topics/a.dita': topic('a', '安装', '<p id="intro">运行安装程序。</p><p>重新启动计算机。</p>'),
    ...extra,
  });
}

after(() => {
  for (const dir of created) rmSync(dir, { recursive: true, force: true });
});
