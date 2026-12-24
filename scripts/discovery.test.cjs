'use strict';

// Someone who finds one package on npm has only that package's page. These tests keep the way from there to the
// others: every package says which set it belongs to and links to the table of the root README, and that table
// names every command.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { workspacePackages } = require('./check-pack.cjs');

const root = path.resolve(__dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(...parts), 'utf8').replace(/\r\n/g, '\n');

const HEADING = 'Which tool do I need?';
const LINK = 'https://github.com/aREversez/dita-tools#which-tool-do-i-need';
const packages = workspacePackages();

/** The text of one "## " section of a Markdown text, without its heading; empty when there is none. */
const section = (text, heading) => (text.split(/^## /m).find((part) => part.startsWith(`${heading}\n`)) ?? '').slice(heading.length);

test('every package says first that it is part of dita-tools, and links to the table of tools', () => {
  for (const { dir, manifest } of packages) {
    const opening = read(dir, 'README.md').split('\n').slice(0, 4).join('\n');
    assert.ok(opening.includes(`> Part of [dita-tools](${LINK})`), `${manifest.name}: README.md must open with the dita-tools line`);
  }
});

test('every package has the keyword that lists the set on npm', () => {
  for (const { manifest } of packages) {
    assert.ok(manifest.keywords.includes('dita-tools'), `${manifest.name}: package.json "keywords" lacks "dita-tools"`);
  }
});

test('the table the packages link to names every command, and no library', () => {
  const table = section(read(root, 'README.md'), HEADING);
  assert.notEqual(table, '', `README.md has no "## ${HEADING}" section`);
  for (const { manifest } of packages) {
    const named = table.includes(`| [\`${manifest.name}\`](packages/${manifest.name}) |`);
    assert.equal(named, manifest.bin !== undefined, `${manifest.name}: ${manifest.bin ? 'missing from' : 'is a library and does not belong in'} the table`);
  }
});
