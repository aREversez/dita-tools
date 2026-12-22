import * as assert from 'node:assert';
import { existsSync, readFileSync } from 'node:fs';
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
    assert.strictEqual(pkg.name, 'dita-mcp');
    assert.notStrictEqual(pkg.private, true, 'npm refuses to publish a private package');
    assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
    assert.strictEqual(pkg.publishConfig?.access, 'public');
  });

  it('names the repository and the folder, which npm compares with the workflow that publishes', () => {
    assert.strictEqual(pkg.repository.type, 'git');
    assert.strictEqual(pkg.repository.url, 'git+https://github.com/aREversez/dita-tools.git');
    assert.strictEqual(pkg.repository.directory, 'packages/dita-mcp');
    assert.ok(pkg.homepage.startsWith('https://github.com/aREversez/dita-tools/'));
    assert.ok(pkg.bugs.url.startsWith('https://github.com/aREversez/dita-tools/'));
  });

  it('has a bin that the build produces', () => {
    assert.deepStrictEqual(Object.keys(pkg.bin), ['dita-mcp']);
    assert.ok(existsSync(join(packageDir, pkg.bin['dita-mcp'])), `${pkg.bin['dita-mcp']} is not built`);
  });

  it('is a command and not a library: nothing but package.json can be imported', () => {
    assert.deepStrictEqual(pkg.exports, { './package.json': './package.json' });
  });

  it('ships the build and the changelog, without source maps that point at source it does not ship, and without the build info of tsc -b', () => {
    assert.deepStrictEqual(pkg.files, ['dist', 'CHANGELOG.md', '!dist/**/*.map', '!dist/**/*.tsbuildinfo']);
  });

  it('builds before it is published, so a publish from a clean checkout has something to ship', () => {
    assert.strictEqual(pkg.scripts.prepublishOnly, 'npm run build');
  });

  it('has its six dependencies at exact versions', () => {
    assert.deepStrictEqual(Object.keys(pkg.dependencies).sort(), ['@dita-viewer/core', '@modelcontextprotocol/sdk', 'dita-project', 'dita-refactor', 'dita-search', 'zod']);
    for (const [name, version] of Object.entries(pkg.dependencies)) {
      assert.match(version, /^\d+\.\d+\.\d+$/, `a range for ${name} would change what the server answers without a release of dita-mcp`);
    }
  });

  it('asks for the dita-project that is in this repository, so the tool is tested against what it will ship with', () => {
    const shared = JSON.parse(readFileSync(join(repoDir, 'packages', 'dita-project', 'package.json'), 'utf8')) as Manifest;
    assert.strictEqual(pkg.dependencies['dita-project'], shared.version);
  });

  it('asks for the dita-refactor that is in this repository, so the tool is tested against what it will ship with', () => {
    const shared = JSON.parse(readFileSync(join(repoDir, 'packages', 'dita-refactor', 'package.json'), 'utf8')) as Manifest;
    assert.strictEqual(pkg.dependencies['dita-refactor'], shared.version);
  });

  it('asks for the dita-search that is in this repository, so the tool is tested against what it will ship with', () => {
    const shared = JSON.parse(readFileSync(join(repoDir, 'packages', 'dita-search', 'package.json'), 'utf8')) as Manifest;
    assert.strictEqual(pkg.dependencies['dita-search'], shared.version);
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
