import * as assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const { problems } = createRequire(__filename)(join(__dirname, '..', '..', 'scripts', 'pack-rules.cjs')) as {
  problems: (files: string[], manifest: { main: string; types: string }) => string[];
};

const manifest = { main: './dist/index.js', types: './dist/index.d.ts' };
const good = ['package.json', 'README.md', 'LICENSE', 'CHANGELOG.md', 'dist/index.js', 'dist/index.d.ts', 'dist/root.js', 'dist/root.d.ts'];

describe('the rules for the tarball', () => {
  it('accept the files of a package that is as it should be', () => {
    assert.deepStrictEqual(problems(good, manifest), []);
  });

  for (const missing of ['package.json', 'README.md', 'LICENSE', 'CHANGELOG.md', 'dist/index.js', 'dist/index.d.ts']) {
    it(`say that ${missing} is missing`, () => {
      const found = problems(
        good.filter((f) => f !== missing),
        manifest,
      );
      assert.ok(found.some((p) => p.includes(missing)), found.join('; '));
    });
  }

  for (const extra of ['src/root.ts', 'test/root.test.ts', 'fixtures/project/guide.ditamap', 'dist-test/test/root.test.js', 'scripts/check-pack.cjs', 'dist/root.js.map', 'tsconfig.json', '.mocharc.json']) {
    it(`say that ${extra} must not be in it`, () => {
      const found = problems([...good, extra], manifest);
      assert.ok(found.some((p) => p.includes(extra)), found.join('; '));
    });
  }

  it('say that the file main names is not there, whatever else is', () => {
    const found = problems(good, { ...manifest, main: './dist/other.js' });
    assert.ok(found.some((p) => p.includes('dist/other.js')), found.join('; '));
  });

  it('say all of what is wrong, not the first', () => {
    assert.strictEqual(problems(['README.md', 'src/a.ts', 'test/b.ts'], manifest).length >= 4, true);
  });

  it('the export list check:pack compares against is the built package export list', () => {
    const script = readFileSync(join(__dirname, '..', '..', 'scripts', 'check-pack.cjs'), 'utf8');
    const block = /const names = \[([\s\S]*?)\];/.exec(script);
    assert.ok(block, 'check-pack.cjs has no names list');
    const listed = [...block[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
    const built = Object.keys(createRequire(__filename)(join(__dirname, '..', '..', 'dist', 'index.js')) as Record<string, unknown>).sort();
    assert.deepStrictEqual(listed, built);
  });
});
