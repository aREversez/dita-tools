import * as assert from 'node:assert';
import { check, CHECK_FLAGS, completenessOptions, isCheckFlag } from '../src/check';
import { fixture } from './fixtures';

const categories = (r: { findings: Array<{ category: string }> }): string[] => r.findings.map((f) => f.category);

describe('switching checks', () => {
  it('turns off a check that is on by default', async () => {
    const dir = fixture('warning-only');
    const map = `${dir}/guide.ditamap`;
    assert.deepStrictEqual(categories(await check(map, { root: dir })), ['unreferenced-link'], 'the control');
    assert.deepStrictEqual((await check(map, { root: dir, checks: { reportUnreferencedLinks: false } })).findings, []);
  });

  it('turns off the two checks dita-check adds to the core defaults', async () => {
    const dir = fixture('duplicate-id');
    const map = `${dir}/guide.ditamap`;
    assert.ok(categories(await check(map, { root: dir })).includes('duplicate-id'), 'the control');
    assert.ok(!categories(await check(map, { root: dir, checks: { checkDuplicateTopicIds: false } })).includes('duplicate-id'));
  });

  it('turns on a check that is off by default', async () => {
    const dir = fixture('unused-key');
    const map = `${dir}/guide.ditamap`;
    assert.deepStrictEqual((await check(map, { root: dir })).findings, [], 'the control');
    assert.deepStrictEqual(categories(await check(map, { root: dir, checks: { reportUnreferencedKeys: true } })), ['unreferenced-key']);
  });

  it('leaves the checks alone that it is not told about', async () => {
    const dir = fixture('duplicate-id');
    const r = await check(`${dir}/guide.ditamap`, { root: dir, checks: { reportUnreferencedLinks: false } });
    assert.ok(categories(r).includes('duplicate-id'));
  });
});

describe('completenessOptions', () => {
  it('starts from the core defaults plus duplicate ids and keys', () => {
    const o = completenessOptions(undefined, []);
    assert.strictEqual(o.reportUnreferencedLinks, true);
    assert.strictEqual(o.checkDuplicateTopicIds, true);
    assert.strictEqual(o.reportDuplicateKeys, true);
    assert.strictEqual(o.reportMultipleRefs, false);
    assert.strictEqual(o.includeRemote, false, 'no network unless asked');
  });

  it('does not reach the network when non-DITA files are not checked, as core itself does not', () => {
    assert.strictEqual(completenessOptions({ includeRemote: true, checkNonDita: false }, []).includeRemote, false);
    assert.strictEqual(completenessOptions({ includeRemote: true }, []).includeRemote, true);
  });

  it('treats a switch that is undefined as not given', () => {
    assert.strictEqual(completenessOptions({ reportUnreferencedLinks: undefined }, []).reportUnreferencedLinks, true);
  });

  it('passes the DITAVAL files on', () => {
    assert.deepStrictEqual(completenessOptions(undefined, ['/v.ditaval']).ditavalFiles, ['/v.ditaval']);
  });
});

describe('CHECK_FLAGS', () => {
  it('are the checks core lists, less useDitaval, which a DITAVAL file implies', () => {
    assert.strictEqual(CHECK_FLAGS.length, 13);
    assert.ok(CHECK_FLAGS.includes('reportUnreferencedLinks'));
    assert.ok(!(CHECK_FLAGS as readonly string[]).includes('useDitaval'));
    assert.ok(isCheckFlag('reportMultipleRefs'));
    assert.ok(!isCheckFlag('useDitaval'));
    assert.ok(!isCheckFlag('nope'));
  });
});
