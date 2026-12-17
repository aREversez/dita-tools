import * as assert from 'node:assert';
import fs, { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { mock } from 'node:test';
import { dirname, join } from 'node:path';
import { planEdits, writePlan, type FilePlan } from '../src';
import { link, map, project, read, topic } from './helpers';

/** A plan that rewrites `usage.dita` to `using.dita` in intro.dita, and moves the file. */
function renamePlan(dir: string): { files: FilePlan[]; move: { oldPath: string; newPath: string } } {
  const intro = join(dir, 'intro.dita');
  const move = { oldPath: join(dir, 'usage.dita'), newPath: join(dir, 'using.dita') };
  return { files: planEdits(new Map([[intro, { text: read(dir, 'intro.dita'), bom: false }]]), [move]), move };
}

const files = (): Record<string, string> => ({
  'guide.ditamap': map('intro.dita', 'usage.dita'),
  'intro.dita': topic('intro', '<xref href="usage.dita"/>'),
  'usage.dita': topic('usage'),
});

describe('writing a plan', () => {
  it('rewrites the references and then moves the file', () => {
    const dir = project(files());
    const { files: plan, move } = renamePlan(dir);
    assert.deepStrictEqual(writePlan(dir, plan, move), { files: 1, moved: true });
    assert.ok(read(dir, 'intro.dita').includes('href="using.dita"'));
    assert.ok(existsSync(join(dir, 'using.dita')) && !existsSync(join(dir, 'usage.dita')));
  });

  it('keeps a byte order mark where there was one', () => {
    const dir = project(files());
    const text = read(dir, 'intro.dita');
    writeFileSync(join(dir, 'intro.dita'), '\ufeff' + text);
    const move = { oldPath: join(dir, 'usage.dita'), newPath: join(dir, 'using.dita') };
    const plan = planEdits(new Map([[join(dir, 'intro.dita'), { text, bom: true }]]), [move]);
    writePlan(dir, plan, move);
    assert.ok(read(dir, 'intro.dita').startsWith('\ufeff<?xml'));
  });

  it('refuses a file that changed since it was read, and writes nothing', () => {
    const dir = project(files());
    const { files: plan, move } = renamePlan(dir);
    writeFileSync(join(dir, 'intro.dita'), topic('intro', 'someone else was here'));
    assert.throws(() => writePlan(dir, plan, move), /intro\.dita changed since it was read; nothing was written/);
    assert.ok(existsSync(move.oldPath) && !existsSync(move.newPath));
  });

  it('makes the folders a move needs, and takes them away again when a later step fails', () => {
    const dir = project(files());
    const move = { oldPath: join(dir, 'usage.dita'), newPath: join(dir, 'a', 'b', 'usage.dita') };
    const plan = planEdits(new Map([[join(dir, 'intro.dita'), { text: read(dir, 'intro.dita'), bom: false }]]), [move]);
    mock.method(fs, 'renameSync', () => {
      throw new Error('EPERM');
    });
    try {
      assert.throws(() => writePlan(dir, plan, move), /cannot be moved \(EPERM\); the files written before it were put back/);
    } finally {
      mock.restoreAll();
    }
    assert.ok(!existsSync(join(dir, 'a')), 'the folders this write made are gone');
    assert.ok(read(dir, 'intro.dita').includes('href="usage.dita"'));
  });

  it('keeps a folder it made that has since gained a file of someone else', () => {
    const dir = project(files());
    const move = { oldPath: join(dir, 'usage.dita'), newPath: join(dir, 'a', 'usage.dita') };
    const plan = planEdits(new Map([[join(dir, 'intro.dita'), { text: read(dir, 'intro.dita'), bom: false }]]), [move]);
    mock.method(fs, 'renameSync', () => {
      writeFileSync(join(dir, 'a', 'theirs.txt'), 'not ours');
      throw new Error('EPERM');
    });
    try {
      assert.throws(() => writePlan(dir, plan, move), (err: unknown) => err instanceof Error && /a was kept, it is not empty$/.test(err.message));
    } finally {
      mock.restoreAll();
    }
    assert.ok(existsSync(join(dir, 'a', 'theirs.txt')));
  });
});

describe('a plan is only written inside the root', () => {
  let dir: string;
  let outside: string;
  let before: Record<string, string>;
  beforeEach(() => {
    dir = project(files());
    outside = project({ 'secret.dita': topic('secret') });
    before = { guide: read(dir, 'guide.ditamap'), intro: read(dir, 'intro.dita'), usage: read(dir, 'usage.dita') };
  });

  /** The tree is as it was: the files, and no folder made on the way to refusing. */
  const untouched = (): void => {
    assert.strictEqual(read(dir, 'guide.ditamap'), before.guide);
    assert.strictEqual(read(dir, 'intro.dita'), before.intro);
    assert.strictEqual(read(dir, 'usage.dita'), before.usage);
    assert.deepStrictEqual(fs.readdirSync(dir).sort(), ['guide.ditamap', 'intro.dita', 'usage.dita']);
    assert.strictEqual(read(outside, 'secret.dita'), topic('secret'));
  };

  const plan = (path: string, extra: Partial<FilePlan> = {}): FilePlan => ({
    path,
    source: { text: 'x', bom: false },
    edits: [{ start: 0, end: 1, newText: 'y' }],
    ...extra,
  });

  it('refuses a file below ../ of the root', () => {
    assert.throws(() => writePlan(dir, [plan(join(dir, '..', 'escaped.dita'))]), /escaped\.dita is outside the root/);
    untouched();
  });

  it('refuses a path that only starts with ../ written out, however it is spelled', () => {
    assert.throws(() => writePlan(dir, [plan(`${dir}/sub/../../escaped.dita`)]), /is outside the root/);
    untouched();
  });

  it('refuses an absolute path that is somewhere else', () => {
    assert.throws(() => writePlan(dir, [plan(join(outside, 'secret.dita'))]), /secret\.dita is outside the root/);
    untouched();
  });

  it('refuses a folder that only has the name of the root as its start', () => {
    assert.throws(() => writePlan(dir, [plan(`${dir}-other/x.dita`)]), /is outside the root/);
    untouched();
  });

  it('refuses a file that will end up outside, though it is inside now', () => {
    assert.throws(() => writePlan(dir, [plan(join(dir, 'intro.dita'), { after: join(outside, 'intro.dita') })]), /intro\.dita is outside the root/);
    untouched();
  });

  it('refuses a move to a place outside, and a move from one', () => {
    assert.throws(() => writePlan(dir, [], { oldPath: join(dir, 'usage.dita'), newPath: join(outside, 'usage.dita') }), /is outside the root/);
    assert.throws(() => writePlan(dir, [], { oldPath: join(outside, 'secret.dita'), newPath: join(dir, 'secret.dita') }), /secret\.dita is outside the root/);
    untouched();
  });

  it('refuses a move that would make folders outside the root, and makes none', () => {
    const newPath = join(dir, '..', `${dirname(outside).length}-new`, 'deep', 'usage.dita');
    assert.throws(() => writePlan(dir, [], { oldPath: join(dir, 'usage.dita'), newPath }), /is outside the root/);
    assert.ok(!existsSync(dirname(dirname(newPath))));
    untouched();
  });

  it('refuses the root itself, and a path that is not absolute', () => {
    assert.throws(() => writePlan(dir, [plan(dir)]), /is outside the root/);
    assert.throws(() => writePlan(dir, [plan('intro.dita')]), /intro\.dita is not an absolute path/);
    untouched();
  });

  it('refuses the whole plan when one path of many is outside, before the first file is written', () => {
    const inside = plan(join(dir, 'intro.dita'), { source: { text: read(dir, 'intro.dita'), bom: false }, edits: [{ start: 0, end: 0, newText: '<!-- -->' }] });
    assert.throws(() => writePlan(dir, [inside, plan(join(outside, 'secret.dita'))]), /secret\.dita is outside the root/);
    untouched();
  });

  it('refuses a file that is reached through a link out of the root', function () {
    if (!link(outside, join(dir, 'out'))) this.skip(); // a link needs a privilege on Windows
    before = { ...before };
    assert.throws(() => writePlan(dir, [plan(join(dir, 'out', 'secret.dita'))]), /secret\.dita is outside the root/);
    assert.strictEqual(read(outside, 'secret.dita'), topic('secret'));
  });

  it('refuses a new folder and file below a link out of the root, which do not exist to be resolved', function () {
    if (!link(outside, join(dir, 'out'))) this.skip();
    const newPath = join(dir, 'out', 'new', 'usage.dita');
    assert.throws(() => writePlan(dir, [], { oldPath: join(dir, 'usage.dita'), newPath }), /is outside the root/);
    assert.ok(!existsSync(join(outside, 'new')), 'nothing was made below the link');
    assert.ok(existsSync(join(dir, 'usage.dita')));
  });

  it('writes a path that goes up and comes back into the root', () => {
    mkdirSync(join(dir, 'sub'));
    const text = read(dir, 'intro.dita');
    const path = join(dir, 'sub', '..', 'intro.dita');
    writePlan(dir, [{ path, source: { text, bom: false }, edits: [{ start: 0, end: 0, newText: '<!-- ok -->' }] }]);
    assert.ok(read(dir, 'intro.dita').startsWith('<!-- ok -->'));
  });
});
