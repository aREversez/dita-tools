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

  it('checks a move source for staleness without rewriting it', () => {
    const dir = project(files());
    const source = join(dir, 'usage.dita');
    const original = fs.readFileSync(source, 'utf8');
    const move = { oldPath: source, newPath: join(dir, 'using.dita') };
    const guard: FilePlan = {
      path: source,
      source: { text: original, bom: false },
      edits: [],
      validateOnly: true,
    };
    writePlan(dir, [guard], move);
    assert.strictEqual(fs.readFileSync(move.newPath, 'utf8'), original);
    assert.ok(!existsSync(source));
  });

  it('refuses a stale validation-only move source without moving it', () => {
    const dir = project(files());
    const source = join(dir, 'usage.dita');
    const move = { oldPath: source, newPath: join(dir, 'using.dita') };
    const guard: FilePlan = {
      path: source,
      source: { text: fs.readFileSync(source, 'utf8'), bom: false },
      edits: [],
      validateOnly: true,
    };
    writeFileSync(source, 'changed after preview');
    assert.throws(() => writePlan(dir, [guard], move), /usage\.dita changed since it was read/);
    assert.ok(existsSync(source));
    assert.ok(!existsSync(move.newPath));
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
    const realRename = fs.renameSync;
    mock.method(fs, 'renameSync', (from: fs.PathLike, to: fs.PathLike) => {
      if (String(to) === move.newPath) throw new Error('EPERM');
      return realRename(from, to);
    });
    try {
      assert.throws(() => writePlan(dir, plan, move), /cannot be moved \(EPERM\); the files written before it were put back/);
    } finally {
      mock.restoreAll();
    }
    assert.ok(!existsSync(join(dir, 'a')), 'the folders this write made are gone');
    assert.ok(read(dir, 'intro.dita').includes('href="usage.dita"'));
  });

  it('puts earlier files back when a later write fails before changing its target', () => {
    const dir = project(files());
    const first = join(dir, 'intro.dita');
    const second = join(dir, 'guide.ditamap');
    const firstRaw = fs.readFileSync(first, 'utf8');
    const secondRaw = fs.readFileSync(second, 'utf8');
    const plan: FilePlan[] = [
      { path: first, source: { text: firstRaw, bom: false }, edits: [{ start: 0, end: 0, newText: '<!-- changed -->' }] },
      { path: second, source: { text: secondRaw, bom: false }, edits: [{ start: 0, end: 0, newText: '<!-- changed -->' }] },
    ];
    const original = fs.writeFileSync.bind(fs);
    let writes = 0;
    mock.method(fs, 'writeFileSync', (...args: Parameters<typeof fs.writeFileSync>) => {
      writes++;
      if (writes === 2) throw new Error('EIO');
      return original(...args);
    });
    try {
      assert.throws(() => writePlan(dir, plan), /guide\.ditamap: cannot be written \(EIO\); the files written before it were put back/);
    } finally {
      mock.restoreAll();
    }
    assert.strictEqual(fs.readFileSync(first, 'utf8'), firstRaw);
    assert.strictEqual(fs.readFileSync(second, 'utf8'), secondRaw);
  });

  it('replaces a file through a sibling temporary file and a rename, and leaves no sibling', () => {
    const dir = project(files());
    const intro = join(dir, 'intro.dita');
    const original = fs.readFileSync(intro, 'utf8');
    const plan: FilePlan[] = [
      { path: intro, source: { text: original, bom: false }, edits: [{ start: 0, end: 0, newText: '<!-- planned -->' }] },
    ];
    const realRename = fs.renameSync;
    let temporary = '';
    let targetBeforeRename = '';
    mock.method(fs, 'renameSync', (from: fs.PathLike, to: fs.PathLike) => {
      if (String(to) === intro) {
        temporary = String(from);
        targetBeforeRename = fs.readFileSync(intro, 'utf8');
        assert.strictEqual(dirname(temporary), dir, 'the replacement sits beside the target');
        assert.ok(fs.readFileSync(temporary, 'utf8').startsWith('<!-- planned -->'), 'the replacement is complete before the rename');
      }
      return realRename(from, to);
    });
    try {
      writePlan(dir, plan);
    } finally {
      mock.restoreAll();
    }
    assert.notStrictEqual(temporary, '', 'the new text was written to a sibling and renamed over the target');
    assert.notStrictEqual(temporary, intro);
    assert.strictEqual(targetBeforeRename, original, 'the target still held its old text until the rename');
    assert.ok(fs.readFileSync(intro, 'utf8').startsWith('<!-- planned -->'));
    assert.deepStrictEqual(fs.readdirSync(dir).sort(), ['guide.ditamap', 'intro.dita', 'usage.dita'], 'no sibling is left behind');
  });

  it('writes through a symbolic link to its target and keeps the link', function () {
    const dir = project({
      'guide.ditamap': map('shared/intro.dita', 'usage.dita'),
      'shared/intro.dita': topic('intro', '<xref href="usage.dita"/>'),
      'usage.dita': topic('usage'),
    });
    const linkPath = join(dir, 'intro.dita');
    try {
      fs.symlinkSync('shared/intro.dita', linkPath, 'file');
    } catch {
      return this.skip();
    }
    const target = join(dir, 'shared', 'intro.dita');
    const plan = planEdits(new Map([[linkPath, { text: fs.readFileSync(target, 'utf8'), bom: false }]]), [
      { oldPath: join(dir, 'usage.dita'), newPath: join(dir, 'using.dita') },
    ]);
    writePlan(dir, plan, { oldPath: join(dir, 'usage.dita'), newPath: join(dir, 'using.dita') });
    assert.ok(fs.lstatSync(linkPath).isSymbolicLink(), 'the link stays a link');
    assert.ok(fs.readFileSync(target, 'utf8').includes('href="using.dita"'), 'the real target is updated');
  });

  it('refuses a file the process cannot write, before changing anything', function () {
    if (process.platform === 'win32' || (typeof process.getuid === 'function' && process.getuid() === 0)) return this.skip();
    const dir = project(files());
    const intro = join(dir, 'intro.dita');
    const original = fs.readFileSync(intro, 'utf8');
    const plan: FilePlan[] = [
      { path: intro, source: { text: original, bom: false }, edits: [{ start: 0, end: 0, newText: '<!-- planned -->' }] },
    ];
    fs.chmodSync(intro, 0o444);
    try {
      assert.throws(() => writePlan(dir, plan), /cannot be written \(EACCES/);
    } finally {
      fs.chmodSync(intro, 0o644);
    }
    assert.strictEqual(fs.readFileSync(intro, 'utf8'), original);
    assert.deepStrictEqual(fs.readdirSync(dir).sort(), ['guide.ditamap', 'intro.dita', 'usage.dita']);
  });

  it('refuses a plan with a later file it cannot write, without writing the earlier ones', function () {
    if (process.platform === 'win32' || (typeof process.getuid === 'function' && process.getuid() === 0)) return this.skip();
    const dir = project(files());
    const plans: FilePlan[] = ['intro.dita', 'usage.dita'].map((name) => ({
      path: join(dir, name),
      source: { text: fs.readFileSync(join(dir, name), 'utf8'), bom: false },
      edits: [{ start: 0, end: 0, newText: '<!-- planned -->' }],
    }));
    fs.chmodSync(plans[1].path, 0o444);
    try {
      assert.throws(() => writePlan(dir, plans), /usage\.dita: cannot be written \(EACCES.*nothing was written/);
    } finally {
      fs.chmodSync(plans[1].path, 0o644);
    }
    assert.strictEqual(fs.readFileSync(plans[0].path, 'utf8'), plans[0].source.text);
  });

  it('writes a file whose name is near the file system limit', function () {
    if (process.platform === 'win32') return this.skip();
    const dir = project(files());
    const path = join(dir, `${'题'.repeat(70)}.dita`);
    const original = topic('long');
    writeFileSync(path, original);
    writePlan(dir, [{ path, source: { text: original, bom: false }, edits: [{ start: 0, end: 0, newText: '<!-- ok -->' }] }]);
    assert.ok(fs.readFileSync(path, 'utf8').startsWith('<!-- ok -->'));
    assert.ok(!fs.readdirSync(dir).some((name) => name.includes('.dita-refactor-')), 'no sibling is left behind');
  });

  it('leaves the target whole and removes the sibling when writing the replacement fails', () => {
    const dir = project(files());
    const intro = join(dir, 'intro.dita');
    const original = fs.readFileSync(intro, 'utf8');
    const plan: FilePlan[] = [
      { path: intro, source: { text: original, bom: false }, edits: [{ start: 0, end: 0, newText: '<!-- planned -->' }] },
    ];
    const realWrite = fs.writeFileSync.bind(fs);
    let attempted = '';
    mock.method(fs, 'writeFileSync', ((...args: Parameters<typeof fs.writeFileSync>) => {
      attempted = String(args[0]);
      realWrite(args[0] as fs.PathOrFileDescriptor, 'cut');
      throw new Error('EIO');
    }) as typeof fs.writeFileSync);
    try {
      assert.throws(() => writePlan(dir, plan), /cannot be written \(EIO\); no file was changed$/);
    } finally {
      mock.restoreAll();
    }
    assert.notStrictEqual(attempted, intro, 'the target was not written in place');
    assert.strictEqual(dirname(attempted), dir);
    assert.strictEqual(fs.readFileSync(intro, 'utf8'), original, 'the target was never cut');
    assert.deepStrictEqual(fs.readdirSync(dir).sort(), ['guide.ditamap', 'intro.dita', 'usage.dita'], 'the cut sibling is gone');
  });

  it('does not overwrite a file changed by another process during rollback', () => {
    const dir = project(files());
    const intro = join(dir, 'intro.dita');
    const original = fs.readFileSync(intro, 'utf8');
    const plan: FilePlan[] = [
      { path: intro, source: { text: original, bom: false }, edits: [{ start: 0, end: 0, newText: '<!-- planned -->' }] },
    ];
    const foreign = 'written by another process';
    const move = { oldPath: join(dir, 'usage.dita'), newPath: join(dir, 'using.dita') };
    const realRename = fs.renameSync;
    mock.method(fs, 'renameSync', (from: fs.PathLike, to: fs.PathLike) => {
      if (String(to) !== move.newPath) return realRename(from, to);
      writeFileSync(intro, foreign);
      throw new Error('EPERM');
    });
    try {
      assert.throws(() => writePlan(dir, plan, move),
        /cannot be moved \(EPERM\); these could not be put back: .*intro\.dita/);
    } finally {
      mock.restoreAll();
    }
    assert.strictEqual(fs.readFileSync(intro, 'utf8'), foreign);
  });

  it('says that a folder cannot be made below a file, in the words of the write, and changes nothing', () => {
    const dir = project(files());
    const before = read(dir, 'intro.dita');
    const move = { oldPath: join(dir, 'usage.dita'), newPath: join(dir, 'intro.dita', 'usage.dita') };
    assert.throws(() => writePlan(dir, [], move), /cannot be created/);
    assert.strictEqual(read(dir, 'intro.dita'), before);
    assert.ok(existsSync(move.oldPath));
  });

  it('refuses a plan whose path cannot be resolved for a reason other than being missing', () => {
    const dir = project(files());
    const move = { oldPath: join(dir, 'usage.dita'), newPath: join(dir, 'using.dita') };
    mock.method(fs, 'realpathSync', () => {
      throw Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' });
    });
    try {
      assert.throws(() => writePlan(dir, [], move), /EACCES/);
    } finally {
      mock.restoreAll();
    }
    assert.ok(existsSync(move.oldPath) && !existsSync(move.newPath));
  });

  it('continues removing parent folders when a child has already disappeared', () => {
    const dir = project(files());
    const move = { oldPath: join(dir, 'usage.dita'), newPath: join(dir, 'a', 'b', 'usage.dita') };
    const plan = planEdits(new Map([[join(dir, 'intro.dita'), { text: read(dir, 'intro.dita'), bom: false }]]), [move]);
    const realRename = fs.renameSync;
    mock.method(fs, 'renameSync', (from: fs.PathLike, to: fs.PathLike) => {
      if (String(to) !== move.newPath) return realRename(from, to);
      fs.rmSync(join(dir, 'a', 'b'), { recursive: true });
      throw new Error('EPERM');
    });
    try {
      assert.throws(() => writePlan(dir, plan, move), /cannot be moved \(EPERM\)/);
    } finally {
      mock.restoreAll();
    }
    assert.ok(!existsSync(join(dir, 'a')), 'the remaining empty parent is removed');
  });

  it('keeps a folder it made that has since gained a file of someone else', () => {
    const dir = project(files());
    const move = { oldPath: join(dir, 'usage.dita'), newPath: join(dir, 'a', 'usage.dita') };
    const plan = planEdits(new Map([[join(dir, 'intro.dita'), { text: read(dir, 'intro.dita'), bom: false }]]), [move]);
    const realRename = fs.renameSync;
    mock.method(fs, 'renameSync', (from: fs.PathLike, to: fs.PathLike) => {
      if (String(to) !== move.newPath) return realRename(from, to);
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
