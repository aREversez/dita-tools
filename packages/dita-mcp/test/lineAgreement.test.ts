import * as assert from 'node:assert';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkProject } from '../src/check';
import { refsOf } from '../src/refsOf';
import { renamePreview } from '../src/rename';
import { whereUsed } from '../src/whereUsed';

// One reference, written in a start tag that spans lines, with its href on the line the tag begins on. Every tool
// that points at it has to name that line: the tools that count from the element (where_used, refs_of, check) and
// the one that counts from the attribute (rename_preview) once disagreed, by the lines between the href and the
// closing ">" of the tag.
describe('the line of a reference in a start tag that spans lines', () => {
  let root: string;
  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'dita-mcp-lines-')));
    mkdirSync(join(root, '.git'));
    writeFileSync(
      join(root, 'm.ditamap'),
      '<?xml version="1.0" encoding="UTF-8"?>\n<map class="- map/map ">\n  <title class="- topic/title ">M</title>\n  <topicref class="- map/topicref " href="a.dita"/>\n  <topicref class="- map/topicref " href="b.dita"/>\n</map>\n',
    );
    writeFileSync(
      join(root, 'a.dita'),
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<topic class="- topic/topic " id="a">',
        '  <title class="- topic/title ">A</title>',
        '  <body class="- topic/body ">',
        '    <p class="- topic/p ">See <xref class="- topic/xref " href="b.dita"',
        '       scope="local"',
        '       format="dita"/>.</p>',
        '    <p class="- topic/p ">And <xref class="- topic/xref " href="gone.dita"',
        '       scope="local"/>.</p>',
        '  </body>',
        '</topic>',
        '',
      ].join('\n'),
    );
    writeFileSync(join(root, 'b.dita'), '<topic class="- topic/topic " id="b"><title class="- topic/title ">B</title></topic>\n');
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const args = (): { root: string; maps: string[] } => ({ root, maps: ['m.ditamap'] });

  it('is the line the tag begins on, in where_used, refs_of, check and rename_preview alike', async () => {
    const used = await whereUsed({ ...args(), file: 'b.dita' }, undefined, root);
    assert.strictEqual(used.uses.items.find((u) => u.file === 'a.dita')?.line, 5);

    const refs = await refsOf({ ...args(), file: 'a.dita' }, undefined, root);
    assert.strictEqual(refs.refs.items.find((r) => r.href === 'b.dita')?.line, 5);

    const renamed = await renamePreview({ ...args(), renames: [{ from: 'b.dita', to: 'c.dita' }] }, undefined, root);
    assert.strictEqual(renamed.edits.items.find((e) => e.file === 'a.dita')?.line, 5);

    const checked = await checkProject({ ...args(), category: 'missing-reference' }, undefined, root);
    assert.strictEqual(checked.findings.items.find((f) => f.file === 'a.dita')?.line, 8);
  });
});

// The same reference with its href on the last line of the tag. Here the two counts differ on purpose: where_used
// names the line the tag begins on, rename_preview the line of the value it rewrites. What has to hold is that they
// point at one reference: the value rename_preview replaces lies inside the tag that where_used names.
describe('a reference whose href is written after the tag begins', () => {
  let root: string;
  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'dita-mcp-lines-')));
    mkdirSync(join(root, '.git'));
    writeFileSync(
      join(root, 'm.ditamap'),
      '<?xml version="1.0" encoding="UTF-8"?>\n<map class="- map/map ">\n  <title class="- topic/title ">M</title>\n  <topicref class="- map/topicref " href="a.dita"/>\n  <topicref class="- map/topicref " href="b.dita"/>\n</map>\n',
    );
    writeFileSync(
      join(root, 'a.dita'),
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<topic class="- topic/topic " id="a">',
        '  <title class="- topic/title ">A</title>',
        '  <body class="- topic/body ">',
        '    <p class="- topic/p ">See <xref class="- topic/xref "',
        '       scope="local"',
        '       href="b.dita"/>.</p>',
        '  </body>',
        '</topic>',
        '',
      ].join('\n'),
    );
    writeFileSync(join(root, 'b.dita'), '<topic class="- topic/topic " id="b"><title class="- topic/title ">B</title></topic>\n');
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('has where_used naming the tag and rename_preview replacing a value inside that tag', async () => {
    const args = { root, maps: ['m.ditamap'] };
    const used = await whereUsed({ ...args, file: 'b.dita' }, undefined, root);
    const use = used.uses.items.find((u) => u.file === 'a.dita');
    assert.strictEqual(use?.line, 5);

    const renamed = await renamePreview({ ...args, renames: [{ from: 'b.dita', to: 'c.dita' }] }, undefined, root);
    const edit = renamed.edits.items.find((e) => e.file === 'a.dita');
    assert.strictEqual(edit?.line, 7);
    assert.strictEqual(edit?.oldText, 'b.dita');

    // Both name the same tag: the edit sits between the "<" of the line where_used reports and that tag's ">".
    const text = readFileSync(join(root, 'a.dita'), 'utf8');
    const lineStart = text.split('\n').slice(0, use.line - 1).join('\n').length + 1;
    const tagStart = text.indexOf('<xref', lineStart);
    const tagEnd = text.indexOf('>', tagStart);
    assert.ok(tagStart >= lineStart && edit.start > tagStart && edit.end <= tagEnd);
    assert.strictEqual(text.slice(edit.start, edit.end), edit.oldText);
  });
});
