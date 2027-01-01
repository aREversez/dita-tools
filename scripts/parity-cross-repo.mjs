// Cross-repository rule parity: run the VS Code extension's production completeness runner and dita-check's
// checkMaps over the SAME rule-parity fixture, with the SAME @dita-viewer/core build, and diff the normalized
// findings. Each repository's own tests lock the fixture's expected.json; this job catches the other failure —
// both adapters moving apart while each still passes its own tests — and a pin bump that integrates a core the
// tools were not built against.
//
// Usage (from the repository root):
//   node scripts/parity-cross-repo.mjs --extension <path-to-vs-code-dita-viewer>
//
// Preparation, in order (the CI workflow .github/workflows/parity.yml does exactly this):
//   1. In the extension checkout: npm ci, npm run build:core, npx tsc -p tsconfig.test.json
//      (the harness src/test/editor/completenessHarness.ts imports no vscode and compiles to dist-test/).
//   2. Pack the extension's workspace core: npm pack -w @dita-viewer/core.
//   3. Here: npm ci, then replace node_modules/@dita-viewer/core with the tarball's package/ folder, so the
//      exact pin is answered by the extension's build instead of the registry. npm run build.
// The script refuses to run when the two cores are not the same version: a diff across different cores would
// compare rules, not adapters.

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const require = createRequire(import.meta.url);

const args = process.argv.slice(2);
const extIndex = args.indexOf('--extension');
if (extIndex === -1 || args[extIndex + 1] === undefined) {
  console.error('usage: node scripts/parity-cross-repo.mjs --extension <path-to-vs-code-dita-viewer>');
  process.exit(2);
}
const ext = resolve(args[extIndex + 1]);

// The fixture ships with core; both sides resolve it through their own installed core, which must be one build.
const fixtureDir = dirname(require.resolve('@dita-viewer/core/fixtures/rule-parity/expected.json'));
const cliCoreVersion = JSON.parse(readFileSync(join(fixtureDir, '..', '..', 'package.json'), 'utf8')).version;
const extCoreVersion = JSON.parse(readFileSync(join(ext, 'packages', 'core', 'package.json'), 'utf8')).version;
if (cliCoreVersion !== extCoreVersion) {
  console.error(`core versions differ: dita-tools installs ${cliCoreVersion}, the extension workspace has ${extCoreVersion}.`);
  console.error('Install the extension\'s packed core over node_modules/@dita-viewer/core first (see the header of this script).');
  process.exit(2);
}

const harnessPath = join(ext, 'dist-test', 'test', 'editor', 'completenessHarness.js');
let harness;
try {
  harness = require(harnessPath);
} catch (error) {
  console.error(`cannot load the extension harness at ${harnessPath}: ${error.message}`);
  console.error('compile it first: npm ci && npm run build:core && npx tsc -p tsconfig.test.json (in the extension checkout).');
  process.exit(2);
}
const { checkMaps } = require(join(root, 'packages', 'dita-check', 'dist', 'check.js'));
const { DEFAULT_COMPLETENESS_OPTIONS } = require('@dita-viewer/core');

// The CLI's default check set (CHECK_PRESETS.build): the core defaults plus duplicate ids and keys. The
// extension's parity tests pass the same options; here both adapters are given them explicitly.
const PARITY_OPTIONS = { ...DEFAULT_COMPLETENESS_OPTIONS, checkDuplicateTopicIds: true, reportDuplicateKeys: true };

const key = (f) => `${f.file}\t${f.line}\t${f.category}\t${f.severity}\t${f.message}`;
const byKey = (a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);

/** The CLI's findings, normalized the way the extension harness normalizes its own. checkMaps already
 * reports paths relative to the root, with forward slashes. */
async function cliFindings(dir, entries, options = {}) {
  const result = await checkMaps(entries, { root: dir, ...options });
  return result.findings
    .map((f) => ({ file: f.file, line: f.line, severity: f.severity, category: f.category, message: f.message }))
    .sort(byKey);
}

const cases = [];
cases.push({
  name: 'plain (no DITAVAL)',
  extension: () => harness.collectExtensionFindings(fixtureDir, { rootMap: 'guide.ditamap', settings: { options: PARITY_OPTIONS } }),
  cli: () => cliFindings(fixtureDir, [{ map: join(fixtureDir, 'guide.ditamap') }]),
});
cases.push({
  name: 'filtered (hide.ditaval)',
  extension: () => harness.collectExtensionFindings(fixtureDir, { rootMap: 'guide.ditamap', settings: { options: PARITY_OPTIONS, ditavalFiles: ['hide.ditaval'] } }),
  cli: () => cliFindings(fixtureDir, [{ map: join(fixtureDir, 'guide.ditamap'), ditaval: join(fixtureDir, 'hide.ditaval') }]),
});
for (const name of readdirSync(join(fixtureDir, 'scenarios')).sort()) {
  const dir = join(fixtureDir, 'scenarios', name);
  const scenario = JSON.parse(readFileSync(join(dir, 'scenario.json'), 'utf8'));
  cases.push({
    name: `scenario ${name}`,
    extension: () => harness.collectScenarioFindings(dir),
    cli: () => cliFindings(
      dir,
      scenario.maps.map((m) => ({ map: join(dir, m.map), ...(m.ditaval === undefined ? {} : { ditaval: join(dir, m.ditaval) }) })),
      { checks: scenario.config.checks, profiling: scenario.config.profiling },
    ),
  });
}

let failed = 0;
for (const c of cases) {
  const [fromExtension, fromCli] = await Promise.all([c.extension(), c.cli()]);
  try {
    assert.deepStrictEqual(fromCli, fromExtension);
    console.log(`ok   ${c.name}: ${fromCli.length} findings, identical`);
  } catch {
    failed += 1;
    const a = new Set(fromExtension.map(key));
    const b = new Set(fromCli.map(key));
    console.error(`FAIL ${c.name}`);
    for (const k of [...a].filter((k) => !b.has(k)).sort()) console.error(`  only in the extension: ${k}`);
    for (const k of [...b].filter((k) => !a.has(k)).sort()) console.error(`  only in dita-check:  ${k}`);
  }
}
console.log(`\n${cases.length - failed}/${cases.length} cases identical (core ${cliCoreVersion}, fixture ${fixtureDir})`);
process.exit(failed === 0 ? 0 : 1);