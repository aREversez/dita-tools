import * as assert from 'node:assert';
import { resolve } from 'node:path';
import { insideRoot, reportPath, samePath } from '../src/paths';

describe('paths in an answer', () => {
  it('are relative to the root and use "/"', () => {
    assert.strictEqual(reportPath('/repo/docs', '/repo/docs/topics/a.dita'), 'topics/a.dita');
    assert.strictEqual(reportPath('/repo/docs', '/repo/other/a.dita'), '../other/a.dita');
  });

  it('compare as core compares them: slashes, and case when the file system ignores it', () => {
    assert.ok(samePath('/repo/A.dita', '/repo/a.dita', false));
    assert.ok(!samePath('/repo/A.dita', '/repo/a.dita', true));
    assert.ok(samePath('/repo/a.dita', '/repo/./a.dita', true));
    assert.ok(samePath('topics\\..\\a.dita', 'a.dita', true), 'a backslash path is a path, not a file name');
  });

  it('make a path of the caller absolute against the root, and do not keep it inside', () => {
    const root = resolve('repo', 'docs');
    assert.strictEqual(insideRoot(root, 'topics/a.dita'), resolve(root, 'topics', 'a.dita'));
    assert.strictEqual(insideRoot(root, resolve('elsewhere', 'a.dita')), resolve('elsewhere', 'a.dita'));
    // Only resolves: a caller that must stay in the root checks the result (and enforceRoots stops the read).
    assert.strictEqual(insideRoot(root, '../../x.dita'), resolve(root, '..', '..', 'x.dita'));
  });
});
