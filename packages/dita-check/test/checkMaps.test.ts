import * as assert from 'node:assert';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check, checkMaps } from '../src/check';
import { fixture } from './fixtures';

const multi = fixture('multi');
const unreferenced = (r: { findings: Array<{ category: string; file: string }> }): string[] =>
  r.findings.filter((f) => f.category === 'unreferenced-link').map((f) => f.file);

describe('checkMaps', () => {
  it('crawls maps without a DITAVAL together, so a topic one map links to and another lists is not "unreferenced"', async () => {
    const alone = await check(join(multi, 'a.ditamap'), { root: multi });
    assert.deepStrictEqual(unreferenced(alone), ['a.dita'], 'the control: alone, the link target is in no map');

    const together = await checkMaps([{ map: join(multi, 'a.ditamap') }, { map: join(multi, 'b.ditamap') }], { root: multi });
    assert.deepStrictEqual(together.findings, []);
    assert.deepStrictEqual(together.maps, ['a.ditamap', 'b.ditamap']);
  });

  it('lists a map once however often it is given', async () => {
    const r = await checkMaps([{ map: join(multi, 'a.ditamap') }, { map: join(multi, '.', 'a.ditamap') }], { root: multi });
    assert.deepStrictEqual(r.maps, ['a.ditamap']);
    assert.strictEqual(unreferenced(r).length, 1);
  });

  it('checks maps that use different DITAVAL files in separate runs, and reports a finding once', async () => {
    const r = await checkMaps(
      [{ map: join(multi, 'a.ditamap') }, { map: join(multi, 'b.ditamap'), ditaval: join(multi, 'b.ditaval') }],
      { root: multi },
    );
    // a.ditamap is in the run without a DITAVAL, b.ditamap in its own: neither sees the other.
    assert.deepStrictEqual(unreferenced(r), ['a.dita']);
  });

  it('reports the same finding once when one map is checked under two DITAVAL files', async () => {
    const a = join(multi, 'a.ditamap');
    const r = await checkMaps([{ map: a }, { map: a, ditaval: join(multi, 'b.ditaval') }], { root: multi });
    assert.deepStrictEqual(unreferenced(r), ['a.dita']);
    assert.deepStrictEqual(r.maps, ['a.ditamap']);
  });

  it('refuses a list that contains a topic, and says which entry', async () => {
    await assert.rejects(
      checkMaps([{ map: join(multi, 'b.ditamap') }, { map: join(multi, 'a.dita') }], { root: multi }),
      /a\.dita: not a DITA map/,
    );
  });

  it('refuses an empty list', async () => {
    await assert.rejects(checkMaps([], { root: multi }), /no map/);
  });

  describe('roots', () => {
    let tmp: string;
    beforeEach(() => {
      tmp = realpathSync(mkdtempSync(join(tmpdir(), 'dita-check-')));
      for (const repo of ['one', 'two']) {
        mkdirSync(join(tmp, repo, '.git'), { recursive: true });
        copyFileSync(join(fixture('clean'), 'guide.ditamap'), join(tmp, repo, 'guide.ditamap'));
        copyFileSync(join(fixture('clean'), 'one.dita'), join(tmp, repo, 'one.dita'));
      }
    });
    afterEach(() => rmSync(tmp, { recursive: true, force: true }));

    it('refuses maps in different repositories unless the root is named', async () => {
      const entries = [{ map: join(tmp, 'one', 'guide.ditamap') }, { map: join(tmp, 'two', 'guide.ditamap') }];
      await assert.rejects(checkMaps(entries), /different repositories.*--root/);
      const r = await checkMaps(entries, { root: tmp });
      assert.deepStrictEqual(r.maps, ['one/guide.ditamap', 'two/guide.ditamap']);
    });

    it('takes the repository of the maps when they share one', async () => {
      writeFileSync(join(tmp, 'one', 'extra.ditamap'), '<map class="- map/map "><title class="- topic/title ">x</title></map>');
      const r = await checkMaps([{ map: join(tmp, 'one', 'guide.ditamap') }, { map: join(tmp, 'one', 'extra.ditamap') }]);
      assert.strictEqual(r.root, join(tmp, 'one'));
    });
  });
});
