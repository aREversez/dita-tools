import * as assert from 'node:assert';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const { problems } = createRequire(__filename)(join(__dirname, '..', '..', 'scripts', 'pack-rules.cjs')) as {
  problems: (files: string[], manifest: { bin: Record<string, string> }) => string[];
};

const manifest = { bin: { 'dita-check': './dist/cli.js' } };
const good = ['package.json', 'README.md', 'LICENSE', 'CHANGELOG.md', 'dist/cli.js', 'dist/check.js', 'dist/check.d.ts'];

describe('the rules for the tarball', () => {
  it('accept the files of a package that is as it should be', () => {
    assert.deepStrictEqual(problems(good, manifest), []);
  });

  for (const missing of ['package.json', 'README.md', 'LICENSE', 'CHANGELOG.md', 'dist/cli.js']) {
    it(`say that ${missing} is missing`, () => {
      const found = problems(
        good.filter((f) => f !== missing),
        manifest,
      );
      assert.ok(found.some((p) => p.includes(missing)), found.join('; '));
    });
  }

  for (const extra of ['src/cli.ts', 'test/check.test.ts', 'fixtures/sample/guide.ditamap', 'dist-test/test/check.test.js', 'action.yml', 'action/run.sh', 'scripts/check-pack.cjs', 'dist/cli.js.map', 'tsconfig.json', '.mocharc.json']) {
    it(`say that ${extra} must not be in it`, () => {
      const found = problems([...good, extra], manifest);
      assert.ok(found.some((p) => p.includes(extra)), found.join('; '));
    });
  }

  it('say that the file the bin names is not there, whatever else is', () => {
    const found = problems(good, { bin: { 'dita-check': './dist/other.js' } });
    assert.ok(found.some((p) => p.includes('dist/other.js')), found.join('; '));
  });

  it('say all of what is wrong, not the first', () => {
    assert.strictEqual(problems(['README.md', 'src/a.ts', 'test/b.ts'], manifest).length >= 4, true);
  });
});
