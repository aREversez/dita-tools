import * as assert from 'node:assert';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const packageDir = resolve(__dirname, '..', '..');
const repoDir = resolve(packageDir, '..', '..');

interface Manifest {
  name: string;
  version: string;
  private?: boolean;
  license: string;
  bin: Record<string, string>;
  exports?: Record<string, string>;
  files: string[];
  engines: { node: string };
  scripts: Record<string, string>;
  dependencies: Record<string, string>;
  repository: { type: string; url: string; directory: string };
  homepage: string;
  bugs: { url: string };
  publishConfig?: { access?: string };
}

describe('package.json', () => {
  const pkg = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8')) as Manifest;

  it('is a public package with a semantic version', () => {
    assert.strictEqual(pkg.name, 'dita-check');
    assert.notStrictEqual(pkg.private, true, 'npm refuses to publish a private package');
    assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
    assert.strictEqual(pkg.publishConfig?.access, 'public');
  });

  it('names the repository and the folder, which npm compares with the workflow that publishes', () => {
    assert.strictEqual(pkg.repository.type, 'git');
    assert.strictEqual(pkg.repository.url, 'git+https://github.com/aREversez/dita-tools.git');
    assert.strictEqual(pkg.repository.directory, 'packages/dita-check');
    assert.ok(pkg.homepage.startsWith('https://github.com/aREversez/dita-tools/'));
    assert.ok(pkg.bugs.url.startsWith('https://github.com/aREversez/dita-tools/'));
  });

  it('has a bin that the build produces', () => {
    assert.deepStrictEqual(Object.keys(pkg.bin), ['dita-check']);
    assert.ok(existsSync(join(packageDir, pkg.bin['dita-check'])), `${pkg.bin['dita-check']} is not built`);
  });

  it('is a command with one library entry, the terminology matcher, and nothing else to import', () => {
    assert.deepStrictEqual(pkg.exports, {
      './terminology': { types: './dist/terminology.d.ts', default: './dist/terminology.js' },
      './package.json': './package.json',
    });
  });

  it('gives an embedder matchTerms without loading anything of Node: no file system, no paths', () => {
    const built = join(packageDir, 'dist', 'terminology.js');
    assert.doesNotMatch(readFileSync(built, 'utf8'), /require\(/);
    assert.ok(existsSync(join(packageDir, 'dist', 'terminology.d.ts')));
    // By the name an embedder writes, so that the exports map is what resolves it.
    const entry = createRequire(__filename)('dita-check/terminology') as typeof import('../src/terminology');
    const rules = entry.parseTerms('[{ "lang": "en", "forbidden": "click on", "use": "click" }]', 'terms.json');
    const found = entry.matchTerms([{ file: 'a.dita', line: 3, lang: 'en-US', text: 'Click on Save.' } as never], rules);
    assert.deepStrictEqual(found.map((f) => [f.file, f.line, f.message]), [['a.dita', 3, 'Use "click" instead of "click on"']]);
  });

  it('ships the build and the changelog, without source maps that point at source it does not ship, and without the build info of tsc -b', () => {
    assert.deepStrictEqual(pkg.files, ['dist', 'CHANGELOG.md', '!dist/**/*.map', '!dist/**/*.tsbuildinfo']);
  });

  it('builds before it is published, so a publish from a clean checkout has something to ship', () => {
    assert.strictEqual(pkg.scripts.prepublishOnly, 'npm run build');
  });

  it('has three dependencies, @dita-viewer/core, dita-project and dita-text, at exact versions', () => {
    assert.deepStrictEqual(Object.keys(pkg.dependencies).sort(), ['@dita-viewer/core', 'dita-project', 'dita-text']);
    for (const [name, version] of Object.entries(pkg.dependencies)) {
      assert.match(version, /^\d+\.\d+\.\d+$/, `a range for ${name} would let it change what is reported without a release of dita-check`);
    }
  });

  it('asks for the workspace versions of dita-project and dita-text, so the tool is tested against what it will ship with', () => {
    for (const name of ['dita-project', 'dita-text']) {
      const shared = JSON.parse(readFileSync(join(repoDir, 'packages', name, 'package.json'), 'utf8')) as Manifest;
      assert.strictEqual(pkg.dependencies[name], shared.version);
    }
  });

  it('asks for the Node that the workspace asks for', () => {
    const root = JSON.parse(readFileSync(join(repoDir, 'package.json'), 'utf8')) as Manifest;
    assert.strictEqual(pkg.engines.node, root.engines.node);
  });

  it('carries the license, which npm only takes from the package folder', () => {
    assert.strictEqual(pkg.license, 'MIT');
    assert.strictEqual(readFileSync(join(packageDir, 'LICENSE'), 'utf8'), readFileSync(join(repoDir, 'LICENSE'), 'utf8'));
  });
});
