'use strict';

// The documentation checks of scripts/docs-check.cjs run in `npm test`, so a broken link, a stale roadmap version,
// a missing manual chapter or an undocumented MCP tool fails `npm run verify` and CI. They read no build output and
// touch no network, so they are cheap on every platform. Two small fixtures below prove that the checks can fail:
// a check that never reports anything would pass the real docs too.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { checks, checkLinks, checkRoadmap } = require('./docs-check.cjs');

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
    'packages/dita-sample/package.json': JSON.stringify({ name: 'dita-sample', version: '0.2.0' }),
  };
  const errors = withTempProject(files, (dir) => checkRoadmap(dir));
  assert.deepEqual(errors, ['docs/roadmap.md: dita-sample is 0.1.0, package.json has 0.2.0']);
});
