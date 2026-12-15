import * as assert from 'node:assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkMaps } from '../src/check';
import { spellingOnDisk } from '../src/exactCase';

// The same answer on every system. On a file system that ignores case (Windows, macOS) this fails if the check
// reads through a host that opens a file in any case; on Linux it passes either way, and the wrapper itself is
// tested in packages/dita-check/test/exactCase.test.ts.
describe('a reference written in another case', () => {
  let dir: string;
  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'dita-case-'));
    mkdirSync(join(dir, 'topics'));
    writeFileSync(join(dir, 'guide.ditamap'), '<map class="- map/map "><topicref class="- map/topicref " href="topics/case.dita"/></map>');
    writeFileSync(join(dir, 'topics', 'Case.dita'), '<topic class="- topic/topic " id="c"><title class="- topic/title ">Case</title></topic>');
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  it('is reported as wrong capitalization and as a missing file', async () => {
    const r = await checkMaps([{ map: join(dir, 'guide.ditamap') }], { root: dir });
    assert.deepStrictEqual(r.findings.map((f) => f.category), ['incorrect-case-reference', 'missing-reference']);
  });

  it('offers the spelling on disk when two spellings are given together', () => {
    assert.strictEqual(spellingOnDisk(join(dir, 'GUIDE.DITAMAP')), join(dir, 'guide.ditamap'));
    assert.strictEqual(spellingOnDisk(join(dir, 'guide.ditamap')), join(dir, 'guide.ditamap'));
    assert.strictEqual(spellingOnDisk(join(dir, 'missing.ditamap')), join(dir, 'missing.ditamap'));
  });
});
