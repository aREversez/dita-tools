import * as assert from 'node:assert';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analysisHostFromFileSystem, type AnalysisHost } from '@dita-viewer/core';
import { nodePlatform } from '@dita-viewer/core/node';
import { checkMaps } from '../src/check';
import { asOnDisk, exactCase } from '../src/exactCase';

const MAP = '<map class="- map/map "><topicref class="- map/topicref " href="topics/case.dita"/></map>';
const TOPIC = '<topic class="- topic/topic " id="c"><title class="- topic/title ">Case</title></topic>';

describe('file names written in another case', () => {
  let dir: string;
  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'dita-case-'));
    mkdirSync(join(dir, 'topics'));
    writeFileSync(join(dir, 'guide.ditamap'), MAP);
    writeFileSync(join(dir, 'topics', 'Case.dita'), TOPIC);
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  // A host that opens a file in any case, as Windows and macOS do, so that this is tested on Linux too.
  const lenient = (): AnalysisHost => {
    const host = analysisHostFromFileSystem(nodePlatform);
    const real = (p: string): string => p.replace(/case\.dita$/, 'Case.dita');
    return { ...host, readFile: (p) => host.readFile(real(p)), exists: (p) => host.exists(real(p)) };
  };

  it('are not found by a host that would open them', async () => {
    const wrong = join(dir, 'topics', 'case.dita');
    assert.strictEqual(await lenient().exists(wrong), true, 'the control');
    const strict = exactCase(lenient(), dir);
    assert.strictEqual(await strict.exists(wrong), false);
    await assert.rejects(strict.readFile(wrong), /no such file/);
    assert.strictEqual(await strict.exists(join(dir, 'topics', 'Case.dita')), true);
    assert.strictEqual(await strict.exists(join(dir, 'Topics', 'Case.dita')), false);
    assert.strictEqual(strict.path.caseSensitive, true);
  });

  // The same answer on every system: this is the test that needs Windows or macOS to fail without the fix.
  it('give a wrong-case finding and a missing one, and leave the file an orphan', async () => {
    const r = await checkMaps([{ map: join(dir, 'guide.ditamap') }], { root: dir, orphans: { ignore: [] } });
    assert.deepStrictEqual(
      r.findings.map((f) => `${f.file} ${f.category}`),
      ['guide.ditamap incorrect-case-reference', 'guide.ditamap missing-reference', 'topics/Case.dita unreferenced-file'],
    );
  });

  it('are refused when a caller names a map that way', () => {
    assert.strictEqual(asOnDisk(dir, 'topics/Case.dita', join(dir, 'topics', 'Case.dita')), join(dir, 'topics', 'Case.dita'));
    assert.throws(() => asOnDisk(dir, 'topics/case.dita', join(dir, 'topics', 'case.dita')), /the name on disk is "Case.dita"/);
    // A folder that was not part of what the caller wrote is put right instead.
    assert.strictEqual(asOnDisk(dir, 'Case.dita', join(dir, 'Topics', 'Case.dita')), join(dir, 'topics', 'Case.dita'));
  });
});
