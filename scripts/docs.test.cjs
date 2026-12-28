'use strict';

// The documentation checks of scripts/docs-check.cjs run in `npm test`, so a broken link, a stale roadmap version or
// claim, a missing manual chapter or an undocumented MCP tool fails `npm run verify` and CI. They read no build output
// and touch no network, so they are cheap on every platform. Every check below has a temporary-project fixture that
// proves it can fail: a check that never reports anything would pass the real docs too.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  checks,
  checkLinks,
  checkRoadmap,
  checkManual,
  checkReadmeTables,
  checkMcpTools,
  checkExamples,
} = require('./docs-check.cjs');

const root = path.resolve(__dirname, '..');

for (const check of checks) {
  test(`docs: ${check.name}`, () => {
    const errors = check.run(root);
    assert.deepEqual(errors, [], `docs:check (${check.id}) found problems:\n  - ${errors.join('\n  - ')}`);
  });
}

function withTempProject(files, run) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dita-docs-check-'));
  try {
    for (const [name, text] of Object.entries(files)) {
      const file = path.join(dir, name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
    }
    return run(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const ROADMAP_HEADER = '# Roadmap\n\n## Where the project is\n\n| Package | Released | State |\n| --- | --- | --- |\n| `dita-mcp` | 0.11.0 | Agent interface |\n\n';
const DIAGNOSTICS_STATUS = {
  features: [
    {
      name: 'project_diagnostics',
      label: 'Project diagnostics',
      package: 'dita-mcp',
      released: '0.11.0',
      evidence: 'synthetic-fixtures',
      realProjectAcceptance: 'open',
    },
  ],
};
const DIAGNOSTICS_PACKAGE = {
  'packages/dita-mcp/package.json': JSON.stringify({ name: 'dita-mcp', version: '0.11.0' }),
  'packages/dita-mcp/CHANGELOG.md': '# Changelog\n\n## 0.11.0 - 2026-12-25\n\n- Added project diagnostics.\n',
  'docs/status.json': JSON.stringify(DIAGNOSTICS_STATUS),
};

test('docs: link check reports a relative link whose file is missing', () => {
  const errors = withTempProject({ 'README.md': '# Sample\n\nSee [the guide](docs/missing.md).\n' }, (dir) => checkLinks(dir));
  assert.equal(errors.length, 1);
  assert.match(errors[0], /README\.md:3: link target not found: docs\/missing\.md/);
});

test('docs: link check reports a heading anchor that is not in the target file', () => {
  const files = { 'README.md': '# Sample\n\nSee [the guide](docs/guide.md#no-such-heading).\n', 'docs/guide.md': '# Guide\n\n## A real heading\n' };
  const errors = withTempProject(files, (dir) => checkLinks(dir));
  assert.equal(errors.length, 1);
  assert.match(errors[0], /heading "#no-such-heading" not found in docs\/guide\.md/);
});

test('docs: roadmap check reports a version that differs from package.json', () => {
  const files = {
    'docs/roadmap.md': '# Roadmap\n\n## Where the project is\n\n| Package | Released | State |\n| --- | --- | --- |\n| `dita-sample` | 0.1.0 | Sample |\n',
    'docs/status.json': JSON.stringify({ features: [] }),
    'packages/dita-sample/package.json': JSON.stringify({ name: 'dita-sample', version: '0.2.0' }),
  };
  const errors = withTempProject(files, (dir) => checkRoadmap(dir));
  assert.deepEqual(errors, ['docs/roadmap.md: dita-sample is 0.1.0, package.json has 0.2.0']);
});

test('docs: roadmap check reports prose that still calls a released feature unreleased', () => {
  const files = {
    ...DIAGNOSTICS_PACKAGE,
    'docs/roadmap.md': `${ROADMAP_HEADER}Project diagnostics is implemented on \`dev\` for \`dita-mcp\` but not yet released.\n`,
  };
  const errors = withTempProject(files, (dir) => checkRoadmap(dir));
  assert.equal(errors.length, 1);
  assert.match(errors[0], /docs\/roadmap\.md:9: says project_diagnostics is unreleased, but docs\/status\.json marks it released in 0\.11\.0/);
});

test('docs: roadmap check reports a real-project claim for a synthetic-only feature', () => {
  const files = {
    ...DIAGNOSTICS_PACKAGE,
    'docs/roadmap.md': `${ROADMAP_HEADER}Project diagnostics is verified on a real project.\n`,
  };
  const errors = withTempProject(files, (dir) => checkRoadmap(dir));
  assert.equal(errors.length, 1);
  assert.match(errors[0], /docs\/roadmap\.md:9: claims real-project evidence for project_diagnostics/);
});

test('docs: manual check reports a chapter missing from the Chinese translation', () => {
  const files = {
    'docs/manual/README.md': '# Manual\n\n- [One](01-one.md)\n',
    'docs/manual/01-one.md': '# One\n',
    'docs/manual/zh-CN/README.md': '# 手册\n\n- [一](01-one.md)\n',
  };
  const errors = withTempProject(files, (dir) => checkManual(dir));
  assert.ok(errors.some((error) => /missing chapters: 01-one\.md/.test(error)));
});

test('docs: README table check reports a missing tool and a library in the tool table', () => {
  const files = {
    'packages/dita-tool/package.json': JSON.stringify({ name: 'dita-tool', version: '1.0.0', bin: { 'dita-tool': 'bin.js' } }),
    'packages/dita-lib/package.json': JSON.stringify({ name: 'dita-lib', version: '1.0.0' }),
    'README.md': '# Sample\n\n## Tools\n\n| Tool | Purpose |\n| --- | --- |\n| [`dita-lib`](packages/dita-lib) | Wrong table |\n\n## Libraries\n\n| Library | Purpose |\n| --- | --- |\n| [`dita-lib`](packages/dita-lib) | Library |\n',
  };
  const errors = withTempProject(files, (dir) => checkReadmeTables(dir));
  assert.ok(errors.some((error) => /missing tool dita-tool/.test(error)));
  assert.ok(errors.some((error) => /dita-lib is not a tool/.test(error)));
});

test('docs: MCP tool check reports a README tool list that differs from server.ts', () => {
  const files = {
    'packages/dita-mcp/src/server.ts': "export const TOOL_NAMES = ['check'];\nserver.registerTool(\n  'check',\n  () => {},\n);\n",
    'packages/dita-mcp/README.md': '# dita-mcp\n\n## Tools\n\n### `other`\n',
  };
  const errors = withTempProject(files, (dir) => checkMcpTools(dir));
  assert.ok(errors.some((error) => /no "### `check`" section for a registered tool/.test(error)));
  assert.ok(errors.some((error) => /documents other, which server\.ts does not register/.test(error)));
});

test('docs: example check reports a stale version pin and an npx library', () => {
  const files = {
    'packages/dita-tool/package.json': JSON.stringify({ name: 'dita-tool', version: '0.2.0', bin: { 'dita-tool': 'bin.js' } }),
    'packages/dita-lib/package.json': JSON.stringify({ name: 'dita-lib', version: '1.0.0' }),
    'README.md': '# Sample\n\nRun `npx dita-tool@0.1.0` and `npx dita-lib`.\n',
  };
  const errors = withTempProject(files, (dir) => checkExamples(dir));
  assert.equal(errors.length, 2);
  assert.ok(errors.some((error) => /pins dita-tool@0\.1\.0, package\.json has 0\.2\.0/.test(error)));
  assert.ok(errors.some((error) => /npx dita-lib names a library without a command/.test(error)));
});

test('docs: example check ignores version pins in plans, changelogs and process docs', () => {
  const files = {
    'packages/dita-tool/package.json': JSON.stringify({ name: 'dita-tool', version: '0.2.0', bin: { 'dita-tool': 'bin.js' } }),
    'README.md': '# Sample\n\nRun `npx dita-tool@0.2.0`.\n',
    'docs/plans/old-plan.md': '# Old plan\n\nRun `npx dita-tool@0.1.0`.\n',
    'packages/dita-tool/CHANGELOG.md': '# Changelog\n\n## 0.1.0\n\n- The old example was `npx dita-tool@0.0.1`.\n',
    'packages/dita-tool/RELEASING.md': '# Releasing\n\n`dita-tool@0.0.1`\n',
    'AGENTS.md': '# Agents\n\nHistorical example: `dita-tool@0.0.1`.\n',
  };
  const errors = withTempProject(files, (dir) => checkExamples(dir));
  assert.deepEqual(errors, []);
});
