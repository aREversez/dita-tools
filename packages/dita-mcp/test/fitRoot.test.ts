import * as assert from 'node:assert';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { checkProject } from '../src/check';
import { fitRoot } from '../src/fitRoot';

describe('the root of a project that is not in a repository', () => {
  let folder: string;
  beforeEach(() => {
    folder = realpathSync(mkdtempSync(join(tmpdir(), 'dita-mcp-fit-')));
    const files = {
      'maps/guide.ditamap': '<map><title>M</title><topicref href="../topics/a.dita"/></map>',
      'topics/a.dita': '<topic id="a"><title>A</title></topic>',
    };
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(dirname(join(folder, name)), { recursive: true });
      writeFileSync(join(folder, name), `<?xml version="1.0"?>${text}`);
    }
  });
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  it('grows from the folder of the map to hold the topics beside it', async () => {
    const args = await fitRoot({ maps: ['maps/guide.ditamap'] }, undefined, folder);
    assert.strictEqual(args.root, folder);
    const result = await checkProject(args, undefined, folder);
    assert.deepStrictEqual(result.refused, []);
    assert.deepStrictEqual(result.findings.items.filter((f) => f.category === 'missing-reference'), []);
  });

  it('leaves a root that the call names', async () => {
    const args = { root: join(folder, 'maps'), maps: ['guide.ditamap'] };
    assert.strictEqual(await fitRoot(args, undefined, folder), args);
  });

  it('leaves the root of a repository', async () => {
    mkdirSync(join(folder, '.git'));
    const args = { maps: ['maps/guide.ditamap'] };
    assert.strictEqual(await fitRoot(args, undefined, folder), args);
  });
});
