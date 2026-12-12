import * as assert from 'node:assert';
import { join } from 'node:path';
import { findUnreferenced } from '../src/unreferenced';
import { projectConfig, projectDir } from './fixtures';

describe('the unreferenced tool', () => {
  it('lists the topic and the image that no map reaches', async () => {
    const result = await findUnreferenced({}, projectConfig(), projectDir);
    assert.deepStrictEqual(result.unreferenced.items, ['dita-check.json', 'images/spare.png', 'orphan.dita']);
    assert.strictEqual(result.scanned, 9);
    assert.deepStrictEqual(result.folders, ['.']);
    assert.deepStrictEqual(result.warnings, []);
  });

  it('takes an include filter, as the dialog it comes from does', async () => {
    const result = await findUnreferenced({ include: '*.dita' }, projectConfig(), projectDir);
    assert.deepStrictEqual(result.unreferenced.items, ['orphan.dita']);
  });

  it('searches the folders it is given, relative to the root', async () => {
    const result = await findUnreferenced({ folders: ['images'] }, projectConfig(), projectDir);
    assert.deepStrictEqual(result.folders, ['images']);
    assert.deepStrictEqual(result.unreferenced.items, ['images/spare.png']);
  });

  it('pages the list', async () => {
    const result = await findUnreferenced({ limit: 2 }, projectConfig(), projectDir);
    assert.strictEqual(result.unreferenced.total, 3);
    assert.strictEqual(result.unreferenced.items.length, 2);
    assert.strictEqual(result.unreferenced.hasMore, true);
  });

  it('says that a DITAVAL does not apply to this search, instead of quietly ignoring it', async () => {
    const config = projectConfig();
    const result = await findUnreferenced({}, { ...config, maps: config.maps?.map((entry) => ({ ...entry, ditaval: join(projectDir, 'admin.ditaval') })) }, projectDir);
    assert.ok(result.warnings.some((w) => /DITAVAL/.test(w)));
  });

  it('refuses a folder outside the root', async () => {
    await assert.rejects(findUnreferenced({ folders: ['../outside-root'] }, projectConfig(), projectDir), /outside the root/);
  });
});
