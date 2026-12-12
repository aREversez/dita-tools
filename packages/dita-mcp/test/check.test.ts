import * as assert from 'node:assert';
import { join } from 'node:path';
import { checkMaps, checkProject } from '../src/check';
import type { Config } from '../src/config';
import { fixture, projectConfig, projectDir } from './fixtures';

describe('the check tool', () => {
  it('reports the broken reference of the project, with the file and line that hold it', async () => {
    const result = await checkProject({}, projectConfig(), projectDir);
    assert.deepStrictEqual(result.maps, ['guide.ditamap']);
    const missing = result.findings.items.find((f) => f.category === 'missing-reference');
    assert.ok(missing);
    assert.strictEqual(missing.file, 'install.dita');
    assert.strictEqual(missing.line, 9);
    assert.strictEqual(missing.severity, 'error');
    assert.match(missing.message, /missing\.dita/);
  });

  it('takes the switches of dita-check.json, so that it reports what CI reports', async () => {
    const config: Config = { ...projectConfig(), checks: { reportUnreferencedLinks: false } };
    const result = await checkProject({}, config, projectDir);
    assert.ok(result.findings.total > 0);
    assert.deepStrictEqual(result.findings.items.filter((f) => f.category === 'unreferenced-link'), []);
  });

  it('pages the findings and says where the next page starts', async () => {
    const all = await checkProject({}, projectConfig(), projectDir);
    const first = await checkProject({ limit: 1 }, projectConfig(), projectDir);
    assert.strictEqual(first.findings.items.length, 1);
    assert.strictEqual(first.findings.total, all.findings.total);
    assert.strictEqual(first.findings.hasMore, true);
    assert.strictEqual(first.findings.nextOffset, 1);
  });

  it('lists no refused file when every reference stays inside the root', async () => {
    const result = await checkProject({}, projectConfig(), projectDir);
    assert.deepStrictEqual(result.refused, []);
  });

  it('keeps the analysis inside the root: a reference that leaves it is an error where it is written', async () => {
    const repo = fixture('outside-root', 'repo');
    const result = await checkMaps([{ map: join(repo, 'docs', 'guide.ditamap') }], { root: repo });
    assert.ok(result.findings.some((f) => f.category === 'missing-reference' && f.file === 'docs/guide.ditamap' && f.line === 4));
    assert.deepStrictEqual(result.refused, ['../secret.dita']);
  });

  it('refuses a map that is not there, naming it', async () => {
    await assert.rejects(checkProject({ maps: ['nope.ditamap'] }, undefined, projectDir), /nope\.ditamap: no such file/);
  });

  it('refuses a root that is not a folder', async () => {
    await assert.rejects(checkProject({ root: join(projectDir, 'guide.ditamap') }, undefined, projectDir), /not a folder/);
  });
});
