import * as assert from 'node:assert';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { findUnscannedReferences, planRename } from '../src';
import { map, project, read, scopeOf, tools, topic, type TestScope } from './helpers';

const scopeWith = (dir: string, maps: string[]): TestScope => ({ root: dir, entries: maps.map((m) => ({ map: join(dir, m) })), rootGuessed: false });

describe('a rename and the files the run did not read', () => {
  const setup = (): string =>
    project({
      'guide.ditamap': map('intro.dita'),
      'intro.dita': topic('intro'),
      'learning/course-book.ditamap': map('../intro.dita', '../intro.dita#intro/info'),
    });

  it('warns which file holds references the rename would change, and leaves them as they are', async () => {
    const dir = setup();
    const plan = await planRename(scopeOf(dir), tools, 'intro.dita', 'introduction.dita', dir);
    assert.deepStrictEqual(plan.warnings, [
      '1 file not reached by the maps of this run holds 2 references the rename would change, not rewritten: learning/course-book.ditamap (2); name the maps that reach it to rewrite those references',
    ]);
    assert.deepStrictEqual(plan.edits.map((e) => e.file), ['guide.ditamap']);
    assert.ok(read(dir, 'learning/course-book.ditamap').includes('intro.dita'));
  });

  it('does not warn, and rewrites them, once the map that reaches the file is named', async () => {
    const dir = setup();
    const plan = await planRename(scopeWith(dir, ['guide.ditamap', 'learning/course-book.ditamap']), tools, 'intro.dita', 'introduction.dita', dir);
    assert.deepStrictEqual(plan.warnings, []);
    assert.deepStrictEqual([...new Set(plan.edits.map((e) => e.file))], ['guide.ditamap', 'learning/course-book.ditamap']);
  });

  it('does not warn about a file that holds no reference to the renamed path', async () => {
    const dir = project({
      'guide.ditamap': map('intro.dita', 'usage.dita'),
      'intro.dita': topic('intro'),
      'usage.dita': topic('usage'),
      'unused.ditamap': map('usage.dita'),
    });
    const plan = await planRename(scopeOf(dir), tools, 'intro.dita', 'introduction.dita', dir);
    assert.deepStrictEqual(plan.warnings, []);
  });

  it('counts the files of a renamed folder as read, and warns only about the map outside it', async () => {
    const dir = project({
      'guide.ditamap': map('topics/a.dita', 'topics/b.dita'),
      'topics/a.dita': topic('a', '<xref href="../topics/b.dita"/>'),
      'topics/b.dita': topic('b'),
      'other.ditamap': map('topics/a.dita'),
    });
    const plan = await planRename(scopeOf(dir), tools, 'topics', 'content', dir);
    assert.deepStrictEqual(plan.warnings, [
      '1 file not reached by the maps of this run holds a reference the rename would change, not rewritten: other.ditamap (1); name the maps that reach it to rewrite those references',
    ]);
    assert.deepStrictEqual([...new Set(plan.edits.map((e) => e.file))].sort(), ['guide.ditamap', 'topics/a.dita']);
  });

  it('says so when an unread file is not UTF-8, because a reference in it was not seen', async () => {
    const dir = project({ 'guide.ditamap': map('intro.dita'), 'intro.dita': topic('intro') });
    writeFileSync(join(dir, 'legacy.dita'), Buffer.concat([Buffer.from('<?xml version="1.0"?><topic id="legacy"><title>Legacy</title><body><p conref="'), Buffer.from([0xff, 0xfe]), Buffer.from('intro.dita"/>'), Buffer.from('</body></topic>')]));
    const plan = await planRename(scopeOf(dir), tools, 'intro.dita', 'introduction.dita', dir);
    assert.ok(plan.warnings.some((w) => /1 file not reached by the maps of this run is not UTF-8.*legacy\.dita/.test(w)), plan.warnings.join(' | '));
    assert.ok(plan.warnings.every((w) => !/would change/.test(w)));
  });

  it('finds the references of the unfiltered files without touching the plan', async () => {
    const dir = setup();
    const texts = new Map([[join(dir, 'guide.ditamap'), { text: read(dir, 'guide.ditamap'), bom: false }], [join(dir, 'intro.dita'), { text: read(dir, 'intro.dita'), bom: false }]]);
    const found = findUnscannedReferences(dir, texts, [{ oldPath: join(dir, 'intro.dita'), newPath: join(dir, 'introduction.dita') }]);
    assert.deepStrictEqual(found.files, [{ file: 'learning/course-book.ditamap', references: 2 }]);
    assert.strictEqual(found.complete, true);
    assert.deepStrictEqual(found.undecodable, []);
    assert.deepStrictEqual(found.unreadable, []);
  });

  it('leaves out what lies inside a renamed folder, which the plan reads or warns about itself', async () => {
    const dir = project({
      'guide.ditamap': map('topics/a.dita'),
      'topics/a.dita': topic('a', '<xref href="../topics/b.dita"/>'),
      'topics/b.dita': topic('b'),
    });
    const texts = new Map([[join(dir, 'guide.ditamap'), { text: read(dir, 'guide.ditamap'), bom: false }]]);
    const found = findUnscannedReferences(dir, texts, [{ oldPath: join(dir, 'topics'), newPath: join(dir, 'content') }]);
    assert.deepStrictEqual(found.files, []);
  });
});
