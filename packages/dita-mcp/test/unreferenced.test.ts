import * as assert from 'node:assert';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { findUnreferenced } from '../src/unreferenced';
import { projectConfig, projectDir } from './fixtures';

const MAP = '<?xml version="1.0" encoding="UTF-8"?>\n<map xml:lang="en"><title>Fixture Map</title><topicref href="topic.dita"/></map>\n';
const TOPIC = '<?xml version="1.0" encoding="UTF-8"?>\n<topic id="t1" xml:lang="en"><title>Widget</title><body><p>Text.</p></body></topic>\n';
const TOPIC_WITH_IMAGES =
  '<?xml version="1.0" encoding="UTF-8"?>\n<topic id="t1" xml:lang="en"><title>Widget</title><body><p>See <image href="images/my%20pic.png" placement="inline"/> for details.</p><p><image href="images/plain.png" placement="break"/></p></body></topic>\n';
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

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

describe('the unreferenced tool with references outside DITA', () => {
  const made: string[] = [];
  const fixture = (files: Record<string, string | Buffer>): string => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dita-mcp-outside-')));
    made.push(dir);
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), content);
    }
    return dir;
  };

  after(() => {
    for (const dir of made) rmSync(dir, { recursive: true, force: true });
  });

  it('moves a file only a CSS url() names out of the deletable list, with its source', async () => {
    const dir = fixture({
      'plain.ditamap': MAP,
      'topic.dita': TOPIC_WITH_IMAGES,
      'custom.css': 'body { background: url("images/css-only.png"); }\n',
      'images/plain.png': PNG,
      'images/my pic.png': PNG,
      'images/css-only.png': PNG,
      'images/orphan.png': PNG,
    });
    const result = await findUnreferenced({ root: dir, maps: ['plain.ditamap'], folders: ['images'] }, undefined, dir);
    assert.deepStrictEqual(result.unreferenced.items, ['images/orphan.png']);
    assert.deepStrictEqual(result.referencedOutsideDita.items, [{ file: 'images/css-only.png', referencedBy: ['custom.css'] }]);
    assert.strictEqual(result.referencedOutsideDita.total, 1);
    assert.strictEqual(result.scanned, 4);
  });

  it('reads .opt and HTML references, and lists every source of a file', async () => {
    const dir = fixture({
      'plain.ditamap': MAP,
      'topic.dita': TOPIC,
      'scenario.opt': '<scenario><entry name="banner" href="assets/banner.png"/><entry name="icon" src="assets/icon.png"/></scenario>\n',
      'templates/footer.html': '<img src="../assets/tile.png"><link href="../assets/icon.png">\n',
      'assets/banner.png': PNG,
      'assets/icon.png': PNG,
      'assets/tile.png': PNG,
      'assets/orphan.png': PNG,
    });
    const result = await findUnreferenced({ root: dir, maps: ['plain.ditamap'], folders: ['assets'] }, undefined, dir);
    assert.deepStrictEqual(result.unreferenced.items, ['assets/orphan.png']);
    assert.deepStrictEqual(result.referencedOutsideDita.items, [
      { file: 'assets/banner.png', referencedBy: ['scenario.opt'] },
      { file: 'assets/icon.png', referencedBy: ['scenario.opt', 'templates/footer.html'] },
      { file: 'assets/tile.png', referencedBy: ['templates/footer.html'] },
    ]);
  });

  it('handles CSS quoting, escapes, queries and fragments, and skips excluded folders and remote URLs', async () => {
    const dir = fixture({
      'plain.ditamap': MAP,
      'topic.dita': TOPIC,
      'custom.css': [
        '.a { background: url(assets/one.png?x=1#y); }',
        ".b { background: url('assets/my%20two.png'); }",
        '.c { background: url("assets/my\\ three.png"); }',
        '.d { background: url(data:image/png;base64,AAAA); }',
        '.e { background: url(https://example.com/assets/orphan.png); }',
      ].join('\n'),
      'out/skip.css': '.f { background: url("../assets/orphan.png"); }\n',
      'assets/one.png': PNG,
      'assets/my two.png': PNG,
      'assets/my three.png': PNG,
      'assets/orphan.png': PNG,
    });
    const result = await findUnreferenced({ root: dir, maps: ['plain.ditamap'], folders: ['assets'] }, undefined, dir);
    assert.deepStrictEqual(result.unreferenced.items, ['assets/orphan.png']);
    assert.deepStrictEqual(result.referencedOutsideDita.items, [
      { file: 'assets/my three.png', referencedBy: ['custom.css'] },
      { file: 'assets/my two.png', referencedBy: ['custom.css'] },
      { file: 'assets/one.png', referencedBy: ['custom.css'] },
    ]);
  });

  it('pages the files referenced outside DITA with the same offset and limit', async () => {
    const dir = fixture({
      'plain.ditamap': MAP,
      'topic.dita': TOPIC,
      'custom.css': '.a { background: url(a.png); } .b { background: url(b.png); } .c { background: url(c.png); }\n',
      'a.png': PNG,
      'b.png': PNG,
      'c.png': PNG,
    });
    const result = await findUnreferenced({ root: dir, maps: ['plain.ditamap'], folders: ['.'], limit: 2 }, undefined, dir);
    assert.deepStrictEqual(result.unreferenced.items, ['custom.css']);
    assert.strictEqual(result.referencedOutsideDita.total, 3);
    assert.strictEqual(result.referencedOutsideDita.items.length, 2);
    assert.strictEqual(result.referencedOutsideDita.hasMore, true);
    assert.strictEqual(result.referencedOutsideDita.nextOffset, 2);
  });
});
