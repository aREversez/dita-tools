import * as assert from 'node:assert';
import { basename, dirname, join } from 'node:path';
import fs, { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync, type PathOrFileDescriptor } from 'node:fs';
import { mock } from 'node:test';
import { tmpdir } from 'node:os';
import { exclusive } from '../src/exclusive';
import { renameApply, renamePreview } from '../src/rename';
import { fixture, projectConfig, projectDir } from './fixtures';
import { loadConfig } from '../src/config';

const textOf = (path: string): string => readFileSync(join(projectDir, path), 'utf8');
const locate = (text: string, offset: number): { line: number; column: number } => {
  const before = text.slice(0, offset);
  return { line: before.split('\n').length, column: offset - before.lastIndexOf('\n') };
};

/** Every folder and file of a tree with the content of the files, to compare a tree with itself later. */
const snapshot = (dir: string, at = ''): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const entry of readdirSync(join(dir, at), { withFileTypes: true })) {
    const rel = at ? `${at}/${entry.name}` : entry.name;
    if (entry.isDirectory()) Object.assign(out, { [`${rel}/`]: '' }, snapshot(dir, rel));
    else out[rel] = readFileSync(join(dir, rel)).toString('hex');
  }
  return out;
};

/** The target file a replacement temporary file is beside, or the path itself when it is not one. */
const replacementTarget = (path: string): string => {
  const match = /^\.(.+)\.dita-refactor-[0-9a-f-]+$/.exec(basename(path));
  return match === null ? path : join(dirname(path), match[1]);
};

/**
 * Makes the `nth` write of a changed file fail with "disk full". A write that puts a file back as it was (the
 * rollback) is let through, so the failure is the one write and not the repair of it. No file mode is involved,
 * which Windows does not honour.
 */
const failOnWrite = (nth: number): void => {
  const real = fs.writeFileSync;
  const originals = new Map<string, string>();
  let changed = 0;
  mock.method(fs, 'writeFileSync', (path: PathOrFileDescriptor, ...rest: unknown[]) => {
    if (typeof path === 'string' && typeof rest[0] === 'string') {
      const target = replacementTarget(path);
      if (!originals.has(target) && existsSync(target)) originals.set(target, readFileSync(target, 'utf8'));
      if (originals.has(target) && originals.get(target) !== rest[0] && ++changed === nth) throw new Error('disk full');
    }
    return (real as (...a: unknown[]) => void)(path, ...rest);
  });
};

describe('the rename preview tool', () => {
  it('finds the references to the renamed topic, in the map and in the key definition', async () => {
    const result = await renamePreview({ renames: [{ from: 'usage.dita', to: 'using.dita' }] }, projectConfig(), projectDir);
    assert.deepStrictEqual(result.renames, [{ from: 'usage.dita', to: 'using.dita' }]);
    assert.strictEqual(result.filesAffected, 2);
    assert.deepStrictEqual(result.edits.items.map((e) => e.file), ['guide.ditamap', 'keys.ditamap']);
    for (const edit of result.edits.items) {
      assert.strictEqual(edit.oldText, 'usage.dita');
      assert.strictEqual(edit.newText, 'using.dita');
    }
  });

  it('gives offsets and lines that cut the old text out of the file and put the new text in its place', async () => {
    const result = await renamePreview({ renames: [{ from: 'usage.dita', to: 'using.dita' }] }, projectConfig(), projectDir);
    for (const edit of result.edits.items) {
      const text = textOf(edit.file);
      assert.strictEqual(text.slice(edit.start, edit.end), edit.oldText);
      assert.deepStrictEqual({ line: edit.line, column: edit.column }, locate(text, edit.start));
      const rewritten = text.slice(0, edit.start) + edit.newText + text.slice(edit.end);
      assert.ok(rewritten.includes('using.dita') && !rewritten.includes('usage.dita'));
    }
  });

  it('writes nothing: the project is as it was after the preview', async () => {
    const before = textOf('guide.ditamap');
    await renamePreview({ renames: [{ from: 'usage.dita', to: 'using.dita' }] }, projectConfig(), projectDir);
    assert.strictEqual(textOf('guide.ditamap'), before);
    assert.strictEqual(existsSync(join(projectDir, 'using.dita')), false);
    assert.strictEqual(existsSync(join(projectDir, 'usage.dita')), true);
  });

  it('says so when the file it is told about is not there, and still previews the references to it', async () => {
    const result = await renamePreview({ renames: [{ from: 'nope.dita', to: 'other.dita' }] }, projectConfig(), projectDir);
    assert.ok(result.warnings.some((w) => /nope\.dita does not exist/.test(w)));
    assert.strictEqual(result.edits.total, 0);
  });

  it('pages the edits', async () => {
    const result = await renamePreview({ renames: [{ from: 'usage.dita', to: 'using.dita' }], limit: 1 }, projectConfig(), projectDir);
    assert.strictEqual(result.edits.total, 2);
    assert.strictEqual(result.edits.items.length, 1);
    assert.strictEqual(result.edits.hasMore, true);
  });

  it('refuses a rename that leaves the root', async () => {
    const outside = fixture('outside-root', 'secret.dita');
    await assert.rejects(renamePreview({ renames: [{ from: 'usage.dita', to: outside }] }, projectConfig(), projectDir), /outside the root/);
  });

  it('warns about a map outside the run that holds references the rename would change, and does not rewrite it', async () => {
    const parent = mkdtempSync(join(tmpdir(), 'dita-mcp-rename-'));
    const dir = join(parent, 'project');
    cpSync(projectDir, dir, { recursive: true });
    try {
      writeFileSync(
        join(dir, 'book.ditamap'),
        '<?xml version="1.0" encoding="UTF-8"?>\n<map class="- map/map " xml:lang="en"><title class="- topic/title ">Book</title><topicref class="- map/topicref " href="usage.dita"/></map>\n',
      );
      const config = loadConfig(join(dir, 'dita-check.json'));
      const result = await renamePreview({ renames: [{ from: 'usage.dita', to: 'using.dita' }] }, config, dir);
      assert.ok(
        result.warnings.some((w) => /1 file not reached by the maps of this run holds a reference the rename would change, not rewritten: book\.ditamap \(1\)/.test(w)),
        result.warnings.join(' | '),
      );
      assert.deepStrictEqual([...new Set(result.edits.items.map((e) => e.file))], ['guide.ditamap', 'keys.ditamap']);
      assert.ok(readFileSync(join(dir, 'book.ditamap'), 'utf8').includes('href="usage.dita"'));
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  });
});


describe('the opt-in rename apply operation', () => {
  const copyProject = (): { dir: string; config: ReturnType<typeof loadConfig>; cleanup: () => void } => {
    const parent = mkdtempSync(join(tmpdir(), 'dita-mcp-rename-'));
    const dir = join(parent, 'project');
    cpSync(projectDir, dir, { recursive: true });
    return { dir, config: loadConfig(join(dir, 'dita-check.json')), cleanup: () => rmSync(parent, { recursive: true, force: true }) };
  };

  it('previews a file reached through a link out of the root without a digest, and refuses to apply it', async () => {
    const copy = copyProject();
    const outside = mkdtempSync(join(tmpdir(), 'dita-mcp-outside-'));
    try {
      writeFileSync(join(outside, 'x.dita'), '<topic id="x"/>');
      try {
        symlinkSync(outside, join(copy.dir, 'linked'), 'dir');
      } catch {
        return; // links are not available here
      }
      const renames = [{ from: 'linked/x.dita', to: 'linked/y.dita' }];
      const preview = await renamePreview({ renames }, copy.config, copy.dir);
      assert.strictEqual(preview.planDigest, undefined);
      assert.ok(preview.warnings.some((w) => /outside the project root/.test(w)));
      await assert.rejects(
        renameApply({ from: renames[0].from, to: renames[0].to, planDigest: 'a'.repeat(64) }, copy.config, copy.dir),
        /outside the project root/,
      );
      assert.ok(existsSync(join(outside, 'x.dita')));
    } finally {
      copy.cleanup();
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it('previews a destination below a link out of the root without a digest, and apply refuses it before it writes', async () => {
    const copy = copyProject();
    const outside = mkdtempSync(join(tmpdir(), 'dita-mcp-outside-'));
    try {
      const before = snapshot(copy.dir);
      try {
        symlinkSync(outside, join(copy.dir, 'linked'), 'dir');
      } catch {
        return; // links are not available here
      }
      const preview = await renamePreview({ renames: [{ from: 'usage.dita', to: 'linked/usage.dita' }] }, copy.config, copy.dir);
      assert.strictEqual(preview.planDigest, undefined, 'a rename that cannot be applied is not given a digest to confirm');
      assert.ok(preview.warnings.some((w) => /no planDigest.*linked\/usage\.dita leads out of the root through a symbolic link/.test(w)), preview.warnings.join('; '));
      await assert.rejects(
        renameApply({ from: 'usage.dita', to: 'linked/usage.dita', planDigest: 'a'.repeat(64) }, copy.config, copy.dir),
        /linked\/usage\.dita leads out of the root through a symbolic link/,
      );
      unlinkSync(join(copy.dir, 'linked')); // the link only: the snapshot is of the project's own files
      assert.deepStrictEqual(snapshot(copy.dir), before);
      assert.deepStrictEqual(readdirSync(outside), []);
    } finally {
      copy.cleanup();
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it('applies only the single-file plan whose preview digest still matches', async () => {
    const copy = copyProject();
    try {
      const preview = await renamePreview({ renames: [{ from: 'usage.dita', to: 'using.dita' }] }, copy.config, copy.dir);
      assert.ok(preview.planDigest);
      const result = await renameApply(
        { from: 'usage.dita', to: 'using.dita', planDigest: preview.planDigest! },
        copy.config,
        copy.dir,
      );
      assert.strictEqual(result.moved, true);
      assert.ok(existsSync(join(copy.dir, 'using.dita')));
      assert.ok(!existsSync(join(copy.dir, 'usage.dita')));
      assert.ok(readFileSync(join(copy.dir, 'guide.ditamap'), 'utf8').includes('using.dita'));
    } finally {
      copy.cleanup();
    }
  });

  it('holds the lock from the plan to the write: a call that arrives meanwhile sees the rename done', async () => {
    const copy = copyProject();
    try {
      const preview = await renamePreview({ renames: [{ from: 'usage.dita', to: 'using.dita' }] }, copy.config, copy.dir);
      const applying = renameApply({ from: 'usage.dita', to: 'using.dita', planDigest: preview.planDigest! }, copy.config, copy.dir);
      const meanwhile = exclusive(async () => readFileSync(join(copy.dir, 'guide.ditamap'), 'utf8'));
      await applying;
      assert.ok((await meanwhile).includes('using.dita'));
    } finally {
      copy.cleanup();
    }
  });

  describe('a folder', () => {
    const TOPIC = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE topic PUBLIC "-//OASIS//DTD DITA Topic//EN" "topic.dtd">\n';
    const withChapter = (): ReturnType<typeof copyProject> => {
      const copy = copyProject();
      mkdirSync(join(copy.dir, 'chap', 'img'), { recursive: true });
      writeFileSync(join(copy.dir, 'chap', 'one.dita'), `${TOPIC}<topic id="one"><title>One</title><body><p><xref href="two.dita"/><xref href="../intro.dita"/></p></body></topic>\n`);
      writeFileSync(join(copy.dir, 'chap', 'two.dita'), `${TOPIC}<topic id="two"><title>Two</title><body><p><xref href="../intro.dita"/></p></body></topic>\n`);
      writeFileSync(join(copy.dir, 'chap', 'img', 'x.bin'), Buffer.from([0, 1, 2]));
      const map = join(copy.dir, 'guide.ditamap');
      writeFileSync(map, readFileSync(map, 'utf8').replace('</map>', '  <topicref href="chap/one.dita"/>\n</map>'));
      return copy;
    };

    it('previews with a digest, and applies: the folder moves whole and the references follow it', async () => {
      const copy = withChapter();
      try {
        const preview = await renamePreview({ renames: [{ from: 'chap', to: 'part/chap' }] }, copy.config, copy.dir);
        assert.match(preview.planDigest ?? '', /^[a-f0-9]{64}$/);
        // two.dita is in the folder but in no map: its reference out of the folder is rewritten all the same
        assert.ok(preview.edits.items.some((e) => e.after !== undefined && e.file.endsWith('two.dita') && e.newText === '../../intro.dita'));
        const result = await renameApply({ from: 'chap', to: 'part/chap', planDigest: preview.planDigest! }, copy.config, copy.dir);
        assert.strictEqual(result.moved, true);
        assert.ok(!existsSync(join(copy.dir, 'chap')));
        assert.ok(existsSync(join(copy.dir, 'part', 'chap', 'img', 'x.bin')));
        assert.ok(readFileSync(join(copy.dir, 'guide.ditamap'), 'utf8').includes('part/chap/one.dita'));
        const one = readFileSync(join(copy.dir, 'part', 'chap', 'one.dita'), 'utf8');
        assert.ok(one.includes('href="two.dita"') && one.includes('href="../../intro.dita"'));
        assert.ok(readFileSync(join(copy.dir, 'part', 'chap', 'two.dita'), 'utf8').includes('href="../../intro.dita"'));
      } finally {
        copy.cleanup();
      }
    });

    it('refuses the apply when a file was added to the folder after the preview, moving nothing', async () => {
      const copy = withChapter();
      try {
        const preview = await renamePreview({ renames: [{ from: 'chap', to: 'part/chap' }] }, copy.config, copy.dir);
        writeFileSync(join(copy.dir, 'chap', 'late.txt'), 'added after the preview');
        await assert.rejects(renameApply({ from: 'chap', to: 'part/chap', planDigest: preview.planDigest! }, copy.config, copy.dir), /changed since the preview/);
        assert.ok(existsSync(join(copy.dir, 'chap', 'late.txt')) && !existsSync(join(copy.dir, 'part')));
      } finally {
        copy.cleanup();
      }
    });

    it('refuses the apply when a file in the folder that no edit touches was changed after the preview', async () => {
      const copy = withChapter();
      try {
        const preview = await renamePreview({ renames: [{ from: 'chap', to: 'part/chap' }] }, copy.config, copy.dir);
        writeFileSync(join(copy.dir, 'chap', 'img', 'x.bin'), Buffer.from([9, 9, 9]));
        await assert.rejects(renameApply({ from: 'chap', to: 'part/chap', planDigest: preview.planDigest! }, copy.config, copy.dir), /changed since the preview/);
        assert.ok(existsSync(join(copy.dir, 'chap')));
      } finally {
        copy.cleanup();
      }
    });

    it('gives no digest for a folder that holds a symbolic link, and refuses to apply it', async () => {
      const copy = withChapter();
      try {
        try {
          symlinkSync(join(copy.dir, 'intro.dita'), join(copy.dir, 'chap', 'link.dita'), 'file');
        } catch {
          return; // links are not available here
        }
        const preview = await renamePreview({ renames: [{ from: 'chap', to: 'part/chap' }] }, copy.config, copy.dir);
        assert.strictEqual(preview.planDigest, undefined);
        assert.ok(preview.warnings.some((w) => /link\.dita in the folder is a symbolic link/.test(w)));
        await assert.rejects(renameApply({ from: 'chap', to: 'part/chap', planDigest: 'a'.repeat(64) }, copy.config, copy.dir), /symbolic link|changed since/);
        assert.ok(existsSync(join(copy.dir, 'chap')));
      } finally {
        copy.cleanup();
      }
    });

    // Where the host allows it: a process that runs as root, and Windows, read a folder with no permissions.
    it('gives no digest for a folder that holds a folder the file system will not list, and refuses to apply it', async function () {
      if (process.platform === 'win32' || (process.getuid !== undefined && process.getuid() === 0)) this.skip();
      const copy = withChapter();
      const locked = join(copy.dir, 'chap', 'img');
      try {
        chmodSync(locked, 0o000);
        const preview = await renamePreview({ renames: [{ from: 'chap', to: 'part/chap' }] }, copy.config, copy.dir);
        assert.strictEqual(preview.planDigest, undefined);
        assert.ok(
          preview.warnings.some((w) => w === 'no planDigest, so rename_apply cannot confirm this rename: img in the folder cannot be read (EACCES), so a digest of what moves cannot be made'),
          preview.warnings.join(' | '),
        );
        await assert.rejects(renameApply({ from: 'chap', to: 'part/chap', planDigest: 'a'.repeat(64) }, copy.config, copy.dir), /img in the folder cannot be read \(EACCES\)/);
        assert.ok(existsSync(join(copy.dir, 'chap')));
        assert.ok(!existsSync(join(copy.dir, 'part')));
      } finally {
        chmodSync(locked, 0o755);
        copy.cleanup();
      }
    });

    it('does not let a root reached through a symbolic link hide a folder moved into itself', async function () {
      const copy = withChapter();
      const link = `${copy.dir}-link`;
      try {
        try {
          symlinkSync(copy.dir, link, 'dir');
        } catch {
          return this.skip();
        }
        // A new name below the folder does not exist yet, so only the folder itself is resolved to its real place.
        const config = loadConfig(join(link, 'dita-check.json'));
        const inside = await renamePreview({ renames: [{ from: 'chap', to: 'chap/sub/chap' }] }, config, link);
        assert.strictEqual(inside.planDigest, undefined);
        assert.ok(inside.warnings.some((w) => /cannot move into itself/.test(w)));
        await assert.rejects(renameApply({ from: 'chap', to: 'chap/sub/chap', planDigest: 'a'.repeat(64) }, config, link), /cannot move into itself/);
        assert.ok(existsSync(join(copy.dir, 'chap', 'one.dita')));
      } finally {
        rmSync(link, { force: true });
        copy.cleanup();
      }
    });

    it('does not confirm a target that exists, or a folder moved into itself, and says so in the preview', async () => {
      const copy = withChapter();
      try {
        mkdirSync(join(copy.dir, 'taken'));
        const exists = await renamePreview({ renames: [{ from: 'chap', to: 'taken' }] }, copy.config, copy.dir);
        assert.strictEqual(exists.planDigest, undefined);
        assert.ok(exists.warnings.some((w) => /taken already exists/.test(w)));
        await assert.rejects(renameApply({ from: 'chap', to: 'taken', planDigest: 'a'.repeat(64) }, copy.config, copy.dir), /already exists/);

        const inside = await renamePreview({ renames: [{ from: 'chap', to: 'chap/sub/chap' }] }, copy.config, copy.dir);
        assert.strictEqual(inside.planDigest, undefined);
        assert.ok(inside.warnings.some((w) => /cannot move into itself/.test(w)));
        await assert.rejects(renameApply({ from: 'chap', to: 'chap/sub/chap', planDigest: 'a'.repeat(64) }, copy.config, copy.dir), /cannot move into itself/);
        assert.ok(existsSync(join(copy.dir, 'chap', 'one.dita')));
      } finally {
        copy.cleanup();
      }
    });
  });

  describe('an apply that fails while it writes', () => {
    afterEach(() => mock.restoreAll());

    it('leaves the tree as it was, the folders it made included', async () => {
      const copy = copyProject();
      try {
        const preview = await renamePreview({ renames: [{ from: 'usage.dita', to: 'new/deep/using.dita' }] }, copy.config, copy.dir);
        assert.ok(preview.planDigest);
        const before = snapshot(copy.dir);
        failOnWrite(1);
        await assert.rejects(
          renameApply({ from: 'usage.dita', to: 'new/deep/using.dita', planDigest: preview.planDigest! }, copy.config, copy.dir),
          /disk full/,
        );
        mock.restoreAll();
        assert.deepStrictEqual(snapshot(copy.dir), before);
        assert.ok(!existsSync(join(copy.dir, 'new')));
      } finally {
        copy.cleanup();
      }
    });

    it('leaves the tree as it was when the move itself is refused', async () => {
      const copy = copyProject();
      try {
        const preview = await renamePreview({ renames: [{ from: 'usage.dita', to: 'new/deep/using.dita' }] }, copy.config, copy.dir);
        const before = snapshot(copy.dir);
        const movedTo = join(copy.dir, 'new', 'deep', 'using.dita');
        const realRename = fs.renameSync;
        mock.method(fs, 'renameSync', (from: fs.PathLike, to: fs.PathLike) => {
          if (String(to) === movedTo) throw new Error('EPERM');
          return realRename(from, to);
        });
        await assert.rejects(
          renameApply({ from: 'usage.dita', to: 'new/deep/using.dita', planDigest: preview.planDigest! }, copy.config, copy.dir),
          /EPERM/,
        );
        mock.restoreAll();
        assert.deepStrictEqual(snapshot(copy.dir), before);
      } finally {
        copy.cleanup();
      }
    });
  });


  it('refuses a stale preview without moving the file or rewriting references', async () => {
    const copy = copyProject();
    try {
      const preview = await renamePreview({ renames: [{ from: 'usage.dita', to: 'using.dita' }] }, copy.config, copy.dir);
      assert.ok(preview.planDigest);
      const map = join(copy.dir, 'guide.ditamap');
      writeFileSync(map, readFileSync(map, 'utf8') + '\n<!-- changed after preview -->\n');
      await assert.rejects(
        renameApply({ from: 'usage.dita', to: 'using.dita', planDigest: preview.planDigest! }, copy.config, copy.dir),
        /changed since the preview/,
      );
      assert.ok(existsSync(join(copy.dir, 'usage.dita')));
      assert.ok(!existsSync(join(copy.dir, 'using.dita')));
      assert.ok(!readFileSync(map, 'utf8').includes('using.dita'));
    } finally {
      copy.cleanup();
    }
  });
});

describe('the rename tools and the paths dita-check.json names', () => {
  it('say which key still names the old path, in the preview and the apply', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dita-mcp-named-'));
    try {
      writeFileSync(join(dir, 'guide.ditamap'), '<map><topicref href="a.dita"/></map>');
      writeFileSync(join(dir, 'a.dita'), '<topic id="a"><title>A</title></topic>');
      writeFileSync(join(dir, 'terms.json'), '[]');
      mkdirSync(join(dir, 'drafts'));
      writeFileSync(join(dir, 'dita-check.json'), JSON.stringify({ maps: ['guide.ditamap'], orphans: { ignore: ['drafts'] }, terms: 'terms.json' }));
      const config = loadConfig(join(dir, 'dita-check.json'));
      const named = (name: string, key: string): string => `dita-check.json names ${name} (${key}); it is not changed, so edit it to the new path`;
      const about = (warnings: string[]): string[] => warnings.filter((w) => w.startsWith('dita-check.json names'));

      const several = await renamePreview(
        { root: dir, maps: ['guide.ditamap'], renames: [{ from: 'drafts', to: 'old' }, { from: 'terms.json', to: 'words.json' }] },
        config,
        dir,
      );
      assert.deepStrictEqual(about(several.warnings), [named('drafts', 'orphans.ignore[0]'), named('terms.json', 'terms[0]')]);

      const preview = await renamePreview({ root: dir, renames: [{ from: 'guide.ditamap', to: 'manual.ditamap' }] }, config, dir);
      assert.deepStrictEqual(about(preview.warnings), [named('guide.ditamap', 'maps[0]')]);
      const applied = await renameApply({ root: dir, from: 'guide.ditamap', to: 'manual.ditamap', planDigest: preview.planDigest! }, config, dir);
      assert.deepStrictEqual(applied.warnings, [named('guide.ditamap', 'maps[0]')]);
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });
});

describe('the rename tools with a baseline', () => {
  it('warns that the findings of the renamed file will count as new in the preview and the apply', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dita-mcp-baseline-'));
    try {
      writeFileSync(join(dir, 'guide.ditamap'), '<map><topicref href="a.dita"/></map>');
      writeFileSync(join(dir, 'a.dita'), '<topic id="a"><title>A</title></topic>');
      writeFileSync(join(dir, 'dita-check.json'), JSON.stringify({ maps: ['guide.ditamap'], baseline: 'baseline.json' }));
      writeFileSync(join(dir, 'baseline.json'), JSON.stringify({ version: 1, findings: [{ file: 'a.dita', category: 'c', message: 'm', count: 1 }] }));
      const config = loadConfig(join(dir, 'dita-check.json'));
      const expected = [
        'baseline.json lists 1 finding under a.dita; it is not changed, so dita-check will report it as new until that entry names the new path',
      ];
      const preview = await renamePreview({ root: dir, renames: [{ from: 'a.dita', to: 'b.dita' }] }, config, dir);
      assert.deepStrictEqual(preview.warnings.filter((w) => w.startsWith('baseline.json')), expected);
      const applied = await renameApply({ root: dir, from: 'a.dita', to: 'b.dita', planDigest: preview.planDigest! }, config, dir);
      assert.deepStrictEqual(applied.warnings, expected);
      assert.ok(existsSync(join(dir, 'b.dita')));
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });

  it('does not read a baseline outside the root, nor warn about it', async () => {
    const outer = mkdtempSync(join(tmpdir(), 'dita-mcp-baseline-outside-'));
    const dir = join(outer, 'project');
    try {
      mkdirSync(dir);
      writeFileSync(join(outer, 'outside.json'), JSON.stringify({ version: 1, findings: [{ file: 'a.dita', category: 'c', message: 'm', count: 3 }] }));
      writeFileSync(join(dir, 'guide.ditamap'), '<map><topicref href="a.dita"/></map>');
      writeFileSync(join(dir, 'a.dita'), '<topic id="a"><title>A</title></topic>');
      writeFileSync(join(dir, 'dita-check.json'), JSON.stringify({ maps: ['guide.ditamap'], baseline: '../outside.json' }));
      const config = loadConfig(join(dir, 'dita-check.json'));
      const preview = await renamePreview({ root: dir, renames: [{ from: 'a.dita', to: 'b.dita' }] }, config, dir);
      assert.ok(!preview.warnings.some((w) => w.includes('outside.json')), preview.warnings.join('\n'));
    } finally {
      rmSync(outer, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });

  it('reads a baseline inside the renamed folder before the folder moves', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dita-mcp-baseline-'));
    try {
      writeFileSync(join(dir, 'guide.ditamap'), '<map><topicref href="docs/a.dita"/></map>');
      mkdirSync(join(dir, 'docs'));
      writeFileSync(join(dir, 'docs', 'a.dita'), '<topic id="a"><title>A</title></topic>');
      writeFileSync(join(dir, 'docs', 'baseline.json'), JSON.stringify({ version: 1, findings: [{ file: 'docs/a.dita', category: 'c', message: 'm', count: 2 }] }));
      writeFileSync(join(dir, 'dita-check.json'), JSON.stringify({ maps: ['guide.ditamap'], baseline: 'docs/baseline.json' }));
      const config = loadConfig(join(dir, 'dita-check.json'));
      const preview = await renamePreview({ root: dir, renames: [{ from: 'docs', to: 'manual' }] }, config, dir);
      const applied = await renameApply({ root: dir, from: 'docs', to: 'manual', planDigest: preview.planDigest! }, config, dir);
      assert.deepStrictEqual(applied.warnings, [
        'dita-check.json names docs/baseline.json (baseline); it is not changed, so edit it to the new path',
        'docs/baseline.json lists 2 findings under docs; it is not changed, so dita-check will report them as new until those entries name the new path',
      ]);
      assert.ok(!existsSync(join(dir, 'docs')) && existsSync(join(dir, 'manual', 'baseline.json')));
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });
});
