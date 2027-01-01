import * as assert from 'node:assert';
import { check, checkMaps } from '../src/check';
import { formatJson, formatText, scopeLines } from '../src/format';
import { fixture } from './fixtures';

describe('what a report says was checked', () => {
  const dir = fixture('clean');
  const map = `${dir}/guide.ditamap`;

  it('counts the files and the maps, and names what was and was not looked for', async () => {
    const [checked, looked, not] = scopeLines(await check(map, { root: dir }));
    assert.strictEqual(checked, 'checked: 2 DITA files, starting from 1 map');
    assert.match(looked, /^looked for: missing topics and maps, undefined keys, .*duplicate keys$/);
    assert.strictEqual(not, 'not checked: schema validity; topics no map reaches (set "orphans" in dita-check.json)');
  });

  it('says that a usual check was switched off, and adds one that was switched on', async () => {
    const [, looked, not] = scopeLines(await check(map, { root: dir, checks: { reportTableProblems: false, reportUnreferencedKeys: true } }));
    assert.ok(!looked.includes('table layout'));
    assert.ok(looked.includes('unused keys'));
    assert.match(not, /table layout \(switched off\)/);
  });

  it('names the profiling preferences when the check is on', async () => {
    const [, looked, not] = scopeLines(await check(map, {
      root: dir,
      checks: { reportProfilingPreferences: true },
      profiling: { attributes: { audience: ['admin'] }, singleValue: [] },
    }));
    assert.ok(looked.includes('profiling preferences'));
    assert.ok(!not.includes('profiling preferences'));
  });

  it('lists the orphan search as done when it was', async () => {
    const [, looked, not] = scopeLines(await checkMaps([{ map }], { root: dir, orphans: { ignore: [] } }));
    assert.match(looked, /topics no map reaches$/);
    assert.strictEqual(not, 'not checked: schema validity');
  });

  it('ends the text report, and stays out of the JSON', async () => {
    const result = await check(map, { root: dir });
    assert.deepStrictEqual(formatText(result).slice(-3), scopeLines(result));
    assert.deepStrictEqual(JSON.parse(formatJson(result)).scope, {
      files: result.scope?.files,
      filtered: false,
      orphans: false,
      orphansSkipped: 0,
      terms: false,
      termsSkipped: 0,
    });
  });
});
