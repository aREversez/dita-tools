// A saved index holds what was extracted when it was built, so a change to what is extracted makes older files answer
// differently from the project. `INDEX_VERSION` is how they are refused, and this is what makes that change noticed:
// one project with the constructs extraction treats differently, and the documents it gave, with their version.
//
// When this fails: raise `INDEX_VERSION`, then run the tests once with UPDATE_INDEX_CONTENT=1 and commit the file. It
// sees only what the project below has in it: a change to the extraction of something else needs that added here.

import * as assert from 'node:assert';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { resolveScope } from 'dita-text';
import { buildSearchIndex, INDEX_VERSION } from '../src';

const EXPECTED = join(__dirname, '..', '..', 'test', 'index-content.json');

const topic = (id: string, body: string): string => `<?xml version="1.0" encoding="UTF-8"?>\n<topic id="${id}" xml:lang="en-US"><title>Title of ${id}</title>\n<shortdesc>About ${id}.</shortdesc>\n<body>\n${body}\n</body></topic>\n`;
const map = (...more: string[]): string => `<?xml version="1.0" encoding="UTF-8"?>\n<map><title>Guide</title>\n<keydef keys="product"><topicmeta><keywords><keyword>Portal</keyword></keywords></topicmeta></keydef>\n${more.join('\n')}\n<topicref href="a.dita"/>\n</map>\n`;

const PROJECT: Record<string, string> = {
  'one.ditamap': map('<topicref href="shared.dita" processing-role="resource-only"/>'),
  'two.ditamap': map('<topicref navtitle="A heading"/>'),
  'shared.dita': topic('shared', '<p id="p">Written once.</p>'),
  'a.dita': topic(
    'a',
    [
      '<p>Open <ph keyref="product"/> now.</p>',
      '<p conref="shared.dita#shared/p"/>',
      '<section><title>Steps</title><ul><li>First item.</li><li><p>Second item.</p></li></ul></section>',
      '<table><tgroup cols="1"><tbody><row><entry>A cell.</entry></row></tbody></tgroup></table>',
      '<codeblock>run --now\n  --twice</codeblock>',
      '<note>Take <b>care</b>.<draft-comment>Not for readers.</draft-comment></note>',
      '<image href="x.png"><alt>A picture.</alt></image>',
    ].join('\n'),
  ),
};

describe('what is extracted into an index', () => {
  let dir: string;
  before(() => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'dita-search-content-')));
    for (const [name, text] of Object.entries(PROJECT)) {
      mkdirSync(dirname(join(dir, name)), { recursive: true });
      writeFileSync(join(dir, name), text);
    }
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  it('is what the current index version was made for; a difference needs a new version', async () => {
    const scope = resolveScope({ root: dir, maps: [join(dir, 'one.ditamap'), join(dir, 'two.ditamap')] }, undefined, dir);
    const { index, skipped } = await buildSearchIndex(scope);
    assert.deepStrictEqual(skipped, []);
    const { version, docs } = index.toJSON();
    if (process.env.UPDATE_INDEX_CONTENT === '1') writeFileSync(EXPECTED, `${JSON.stringify({ version, docs }, null, 1)}\n`);
    const expected = JSON.parse(readFileSync(EXPECTED, 'utf8')) as { version: number; docs: unknown };
    assert.strictEqual(expected.version, INDEX_VERSION, 'test/index-content.json is of another index version: make it again');
    assert.deepStrictEqual(docs, expected.docs, 'what is extracted changed: raise INDEX_VERSION, then make test/index-content.json again');
  });

  it('records what built it', async () => {
    const { index } = await buildSearchIndex(resolveScope({ root: dir, maps: [join(dir, 'one.ditamap')] }, undefined, dir));
    const own = (JSON.parse(readFileSync(join(__dirname, '..', '..', 'package.json'), 'utf8')) as { version: string; dependencies: Record<string, string> });
    assert.deepStrictEqual([index.built?.search, index.built?.text, index.built?.core], [own.version, own.dependencies['dita-text'], own.dependencies['@dita-viewer/core']]);
    assert.ok(!Number.isNaN(Date.parse(index.built?.at ?? '')));
  });
});
