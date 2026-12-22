// Small DITA projects in folders of their own, because these tests write (a saved index) and run the command.

import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const created: string[] = [];

const MAP_HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE map PUBLIC "-//OASIS//DTD DITA Map//EN" "map.dtd">\n';
const TOPIC_HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE topic PUBLIC "-//OASIS//DTD DITA Topic//EN" "topic.dtd">\n';

export const map = (...refs: string[]): string => `${MAP_HEAD}<map><title>Guide</title>\n${refs.map((r) => `  <topicref href="${r}"/>`).join('\n')}\n</map>\n`;
export const topic = (id: string, title: string, body: string, lang?: string): string =>
  `${TOPIC_HEAD}<topic id="${id}"${lang === undefined ? '' : ` xml:lang="${lang}"`}><title>${title}</title><body>${body}</body></topic>\n`;

/** Writes `files` (relative path to text) into a new folder and returns it. */
export function project(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'dita-search-'));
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

/**
 * A guide of two topics: how to install (a task with a code block and a reused paragraph) and a Chinese one. The
 * second topic conrefs a paragraph of the first.
 */
export function guide(extra: Record<string, string> = {}): string {
  return project({
    'guide.ditamap': map('topics/install.dita', 'topics/cn.dita'),
    'topics/install.dita': topic(
      'install',
      'Install the product',
      '<p id="warn">Back up your files before you install.</p><p>Run the installer, then restart.</p><codeblock>setup --silent</codeblock>',
      'en-US',
    ),
    'topics/cn.dita': topic('cn', '安装产品', '<p conref="install.dita#install/warn"/><p>运行安装程序，然后重新启动。</p>', 'zh-CN'),
    ...extra,
  });
}

after(() => {
  for (const dir of created) rmSync(dir, { recursive: true, force: true });
});
