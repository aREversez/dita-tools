import * as assert from 'node:assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkMaps } from '../src/check';
import { formatJson, scopeLines } from '../src/format';

const HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';
const map = (href: string, extra = ''): string =>
  `${HEAD}<map class="- map/map "><topicref class="- map/topicref " href="${href}"${extra}/></map>\n`;
const topic = (id: string): string => `${HEAD}<topic class="- topic/topic " id="${id}"><title class="- topic/title ">${id}</title></topic>\n`;

/** A project whose map lists `bad.dita`, which is a folder: it is there and cannot be read, also for root. */
const project = (extraMapAttributes = '', files: Record<string, string> = {}): string => {
  const dir = mkdtempSync(join(tmpdir(), 'dita-check-unreadable-'));
  writeFileSync(join(dir, 'g.ditamap'), map('bad.dita', extraMapAttributes));
  mkdirSync(join(dir, 'bad.dita'));
  writeFileSync(join(dir, 'child.dita'), topic('child'));
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
  return dir;
};

const UNREADABLE = { file: 'bad.dita', line: 1, severity: 'error', category: 'validation', message: 'File could not be read' };

/** A folder that stands in for a file is also reported as a folder reference, which a locked file is not. */
const found = (result: { findings: Array<{ category: string }> }): unknown[] => result.findings.filter((f) => f.category !== 'folder-reference');

describe('a file the check cannot read', () => {
  it('is an error, so that a run that did not check it does not pass', async () => {
    const dir = project();
    try {
      const result = await checkMaps([{ map: join(dir, 'g.ditamap') }], { root: dir });
      assert.deepStrictEqual(found(result), [UNREADABLE]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('is reported once for a map, which core already reports', async () => {
    const dir = project();
    mkdirSync(join(dir, 'bad.ditamap'));
    writeFileSync(join(dir, 'g.ditamap'), `${HEAD}<map class="- map/map "><mapref class="+ map/topicref mapgroup-d/mapref " href="bad.ditamap" format="ditamap"/></map>\n`);
    try {
      const result = await checkMaps([{ map: join(dir, 'g.ditamap') }], { root: dir });
      assert.strictEqual(result.findings.filter((f) => f.file === 'bad.ditamap').length, 1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('leaves out the search for unreferenced topics, and the report says why', async () => {
    const dir = project();
    try {
      const result = await checkMaps([{ map: join(dir, 'g.ditamap') }], { root: dir, orphans: { ignore: [] } });
      assert.deepStrictEqual(found(result), [UNREADABLE]);
      const text = scopeLines(result).join('\n');
      assert.match(text, /topics no map reaches \(a file could not be read\)/);
      assert.doesNotMatch(text, /set "orphans"/);
      assert.strictEqual((JSON.parse(formatJson(result)) as { scope: { orphans: boolean } }).scope.orphans, false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('is found by the unfiltered crawl of the search too, when a DITAVAL keeps the check from it', async () => {
    const dir = project(' audience="internal"', {
      'out.ditaval': `${HEAD}<val><prop att="audience" val="internal" action="exclude"/></val>\n`,
    });
    try {
      const result = await checkMaps([{ map: join(dir, 'g.ditamap'), ditaval: join(dir, 'out.ditaval') }], { root: dir, orphans: { ignore: [] } });
      assert.deepStrictEqual(found(result), [UNREADABLE]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
