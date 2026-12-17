import * as assert from 'node:assert';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { writePlan } from '../src/apply';
import { planLinks } from '../src/links';
import { resolveScope, type Scope } from '../src/scope';
import { map, project, read, scopeOf, topic } from './helpers';

const DITAVAL = '<?xml version="1.0" encoding="UTF-8"?>\n<val>\n  <prop action="exclude" att="audience" val="internal"/>\n</val>\n';

/** A scope whose run applies `ditaval`, as dita-check.json would. */
const scopeWith = (dir: string, ditaval: string): Scope =>
  resolveScope({ root: dir, maps: [join(dir, 'guide.ditamap')], ditaval: join(dir, ditaval) }, undefined, dir);

describe('repairing broken links', () => {
  it('points a reference at the one file of that name, and rewrites it when told to', async () => {
    const dir = project({
      'guide.ditamap': map('intro.dita', 'usage.dita'),
      'topics/intro.dita': topic('intro'),
      'usage.dita': topic('usage', '<xref href="intro.dita"/>'),
    });
    const plan = await planLinks(scopeOf(dir));
    assert.strictEqual(plan.brokenTargets, 1);
    assert.strictEqual(plan.brokenReferences, 2);
    assert.deepStrictEqual(plan.fixes, [{ target: 'intro.dita', to: 'topics/intro.dita', kind: 'unique', references: 2 }]);
    assert.deepStrictEqual(plan.left, []);
    assert.deepStrictEqual(plan.edits.map((e) => [e.file, e.oldText, e.newText]), [
      ['guide.ditamap', 'intro.dita', 'topics/intro.dita'],
      ['usage.dita', 'intro.dita', 'topics/intro.dita'],
    ]);

    assert.ok(read(dir, 'guide.ditamap').includes('href="intro.dita"'), 'planning writes nothing');
    writePlan(plan.root, plan.files);
    assert.ok(read(dir, 'guide.ditamap').includes('href="topics/intro.dita"'));
    assert.ok(read(dir, 'usage.dita').includes('href="topics/intro.dita"'));
    assert.strictEqual((await planLinks(scopeOf(dir))).brokenReferences, 0, 'nothing is broken after the repair');
  });

  it('lists, and does not touch, a reference to a name that exists nowhere', async () => {
    const dir = project({ 'guide.ditamap': map('gone.dita', 'usage.dita'), 'usage.dita': topic('usage') });
    const plan = await planLinks(scopeOf(dir));
    assert.deepStrictEqual(plan.left, [{ target: 'gone.dita', kind: 'none', candidates: [], references: 1 }]);
    assert.strictEqual(plan.files.length, 0);
  });

  it('lists the candidates when several files have the name, and picks none of them', async () => {
    const dir = project({
      'guide.ditamap': map('a.dita'),
      'one/a.dita': topic('a'),
      'two/a.dita': topic('a2'),
    });
    const plan = await planLinks(scopeOf(dir));
    assert.strictEqual(plan.left.length, 1);
    assert.strictEqual(plan.left[0].kind, 'multiple');
    assert.deepStrictEqual([...plan.left[0].candidates].sort(), ['one/a.dita', 'two/a.dita']);
    assert.strictEqual(plan.files.length, 0);
  });

  it('repairs a name that differs in case only just when asked, since it is another file on Linux', async () => {
    const dir = project({ 'guide.ditamap': map('Intro.dita'), 'intro.dita': topic('intro') });
    const asked = await planLinks(scopeOf(dir));
    assert.deepStrictEqual(asked.left.map((l) => [l.target, l.kind, l.candidates]), [['Intro.dita', 'case', ['intro.dita']]]);
    assert.strictEqual(asked.files.length, 0);

    const accepted = await planLinks(scopeOf(dir), { acceptCase: true });
    assert.deepStrictEqual(accepted.fixes.map((f) => [f.target, f.to, f.kind]), [['Intro.dita', 'intro.dita', 'case']]);
    writePlan(accepted.root, accepted.files);
    assert.ok(read(dir, 'guide.ditamap').includes('href="intro.dita"'));
  });

  it('keeps the byte order mark and the line endings of the file it writes', async () => {
    const text = map('intro.dita').replace(/\n/g, '\r\n');
    const dir = project({ 'guide.ditamap': `﻿${text}`, 'topics/intro.dita': topic('intro') });
    const plan = await planLinks(scopeOf(dir));
    writePlan(plan.root, plan.files);
    const written = read(dir, 'guide.ditamap');
    assert.strictEqual(written, `﻿${text.replace('href="intro.dita"', 'href="topics/intro.dita"')}`);
  });

  it('refuses to write a file that changed after it was read, and writes none of the others', async () => {
    const dir = project({
      'guide.ditamap': map('intro.dita', 'usage.dita'),
      'topics/intro.dita': topic('intro'),
      'usage.dita': topic('usage', '<xref href="intro.dita"/>'),
    });
    const plan = await planLinks(scopeOf(dir));
    const before = read(dir, 'guide.ditamap');
    writeFileSync(join(dir, 'usage.dita'), topic('usage', 'edited meanwhile'));
    assert.throws(() => writePlan(plan.root, plan.files), /usage\.dita changed since it was read; nothing was written/);
    assert.strictEqual(read(dir, 'guide.ditamap'), before);
  });

  it('has nothing to do in a project with no broken reference', async () => {
    const dir = project({ 'guide.ditamap': map('usage.dita'), 'usage.dita': topic('usage') });
    const plan = await planLinks(scopeOf(dir));
    assert.strictEqual(plan.brokenReferences, 0);
    assert.strictEqual(plan.files.length, 0);
    assert.ok(existsSync(join(dir, 'usage.dita')));
  });
});

describe('a run under a DITAVAL', () => {
  const files = (): Record<string, string> => ({
    'guide.ditamap': map('scope.dita'),
    'scope.dita': topic('scope', '<xref href="gone.dita"/><ph audience="internal"><xref href="hidden.dita"/></ph>'),
    'keep.ditaval': DITAVAL,
  });

  it('does not report a reference in content the DITAVAL leaves out, as dita-check does not', async () => {
    const dir = project(files());
    const plan = await planLinks(scopeWith(dir, 'keep.ditaval'));
    assert.deepStrictEqual(plan.left.map((l) => l.target), ['gone.dita']);
    assert.deepStrictEqual(plan.warnings, ['1 reference is in content the DITAVAL leaves out, and is not looked at']);
  });

  it('reports both without the DITAVAL, so the filter is what hides the second', async () => {
    const dir = project(files());
    const plan = await planLinks(scopeOf(dir));
    assert.deepStrictEqual(plan.left.map((l) => l.target).sort(), ['gone.dita', 'hidden.dita']);
    assert.deepStrictEqual(plan.warnings, []);
  });

  it('keeps a reference of the same value that the DITAVAL leaves in', async () => {
    const dir = project({
      'guide.ditamap': map('scope.dita'),
      'scope.dita': topic('scope', '<xref href="gone.dita"/><ph audience="internal"><xref href="gone.dita"/></ph>'),
      'keep.ditaval': DITAVAL,
    });
    const plan = await planLinks(scopeWith(dir, 'keep.ditaval'));
    assert.deepStrictEqual(plan.left.map((l) => [l.target, l.references]), [['gone.dita', 1]]);
  });
});

describe('repairing links: what a build wrote is not a candidate', () => {
  it('lists a reference whose only match is in the build output, and still repairs one that is in the project', async () => {
    const dir = project({
      'guide.ditamap': map('intro.dita', 'usage.dita'),
      'out/html5/intro.dita': topic('intro'),
      'topics/usage.dita': topic('usage'),
    });
    const plan = await planLinks(scopeOf(dir));
    assert.deepStrictEqual(plan.fixes.map((f) => [f.target, f.to]), [['usage.dita', 'topics/usage.dita']]);
    assert.deepStrictEqual(plan.left.map((l) => [l.target, l.kind, l.candidates]), [['intro.dita', 'none', []]]);
  });

  it('skips those folders only at the top of the root: a topic folder called build further down stays', async () => {
    const dir = project({ 'guide.ditamap': map('intro.dita'), 'docs/build/intro.dita': topic('intro') });
    const plan = await planLinks(scopeOf(dir));
    assert.deepStrictEqual(plan.fixes.map((f) => f.to), ['docs/build/intro.dita']);
  });

  describe('when no root is named and there is no repository', () => {
    /** maps/ beside topics/, as a project outside a repository often is; the topic was moved without its references. */
    const layout = (): Record<string, string> => ({
      'maps/book.ditamap': map('../topics/real.dita'),
      'moved/real.dita': topic('real'),
    });
    const guessed = (dir: string): Scope => resolveScope({ maps: [join(dir, 'maps/book.ditamap')] }, undefined, dir);

    it('says that the root is the folder of the map and that what lies outside it was not read, instead of finding nothing', async () => {
      const dir = project(layout());
      const plan = await planLinks(guessed(dir));
      assert.deepStrictEqual(plan.left.map((l) => [l.kind, l.candidates]), [['none', []]]);
      assert.strictEqual(plan.warnings.length, 1);
      assert.match(plan.warnings[0], /no repository was found/);
      assert.match(plan.warnings[0], /\.\.\/topics\/real\.dita/);
      assert.match(plan.warnings[0], /--root/);
    });

    it('stays quiet when a root is named, and finds the file outside the map\'s folder', async () => {
      const dir = project(layout());
      const plan = await planLinks(resolveScope({ root: dir, maps: [join(dir, 'maps/book.ditamap')] }, undefined, dir));
      assert.deepStrictEqual(plan.fixes.map((f) => [f.to, f.kind]), [['moved/real.dita', 'unique']]);
      assert.deepStrictEqual(plan.warnings, []);
    });

    it('stays quiet when nothing the project names lies outside the folder of the map', async () => {
      const dir = project({ 'maps/book.ditamap': map('a.dita'), 'maps/a.dita': topic('a') });
      assert.deepStrictEqual((await planLinks(guessed(dir))).warnings, []);
    });

    it('stays quiet in a repository, whose root is the repository', async () => {
      const dir = project({ ...layout(), '.git/HEAD': 'ref: refs/heads/main\n' });
      const plan = await planLinks(guessed(dir));
      assert.deepStrictEqual(plan.fixes.map((f) => f.to), ['moved/real.dita']);
      assert.deepStrictEqual(plan.warnings, []);
    });
  });
});
