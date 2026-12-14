import * as assert from 'node:assert';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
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
