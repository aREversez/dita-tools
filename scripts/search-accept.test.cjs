'use strict';

// The acceptance script gives the baseline for ranking changes, so what it counts is held here on a small project
// whose ranks are known. No time is checked.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const script = path.join(__dirname, 'search-accept.cjs');
const topic = (id, body) => `<?xml version="1.0" encoding="UTF-8"?>\n<topic id="${id}"><title>${id}</title><body><p>${body}</p></body></topic>\n`;

function run(phrases) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dita-accept-test-')));
  try {
    const files = {
      'guide.ditamap': '<?xml version="1.0" encoding="UTF-8"?>\n<map><title>G</title><topicref href="a.dita"/><topicref href="b.dita"/></map>\n',
      'a.dita': topic('a', 'mesh mesh mesh'),
      'b.dita': topic('b', 'one mesh among many other words here'),
      'phrases.tsv': phrases,
    };
    for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text);
    return spawnSync(process.execPath, [script, '--phrases', 'phrases.tsv', '--map', 'guide.ditamap'], { cwd: dir, encoding: 'utf8' });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

test('reports the topic ranks, recall at 5 and the mean reciprocal rank', () => {
  // Ranks 1, 2 and none, with a byte order mark and CRLF as a Windows editor writes them.
  const r = run('\uFEFF# comment\r\nmesh\ta.dita\r\nmesh\tb.dita\r\nabsent\ta.dita\r\n');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Phrases: 3\. Recall at 5: 0\.67\. Mean reciprocal rank: 0\.500\./);
  assert.match(r.stdout, /\| mesh \| b\.dita \| 2 \| 2 \| 2 \|/);
  assert.match(r.stdout, /\| absent \| a\.dita \| not found \| not found \| 0 \|/);
  assert.match(r.stdout, /## Chunks\n\n\d+ chunks;/);
  assert.match(r.stdout, /## Failures to look at/);
  assert.match(r.stdout, /`absent` — wanted `a\.dita`, topic rank not found\.\n  - no hits/);
});

test('refuses a wanted file that the index does not have, so that a typing error is not counted as a miss', () => {
  const r = run('mesh\taa.dita\n');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /phrases\.tsv:1: no text of aa\.dita is in the index/);
});
