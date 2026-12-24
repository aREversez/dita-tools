'use strict';

// The measurements of step 6 of docs/acceptance-runbook.md on a real project: where the wanted topic comes for phrases
// you know the answer to, the time and size of the index, and the sizes of the chunks. These are the baseline that a
// change to ranking is judged against, so they are made the same way each time. Run `npm run build` first.
//
//   node scripts/search-accept.cjs --phrases phrases.tsv --map en/guide.ditamap [--out report.md]
//
// The phrase file is UTF-8, one phrase to a line: the query, a tab, the file of the topic that should answer it,
// relative to the root. Several files that would each answer are separated by "|". Empty lines and lines that start
// with "#" are skipped.
//
//   保存为<TAB>topics/save.dita
//   "save as"<TAB>topics/save.dita|topics/export.dita
//
// The report holds your phrases and file names, so keep it, and the phrase file, out of this repository.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const PASSED_ON = new Set(['--map', '--root', '--ditaval', '--config', '--lang']);
const USAGE = 'usage: node scripts/search-accept.cjs --phrases <file> [--out <file>] [--max-chars <n>] [--map <file>]... [--root <dir>] [--ditaval <file>] [--config <file>] [--lang <code>]';

class Stop extends Error {}

function parseArgs(argv) {
  const args = { passed: [], maxChars: 1200 };
  for (let i = 0; i < argv.length; i += 2) {
    const [name, value] = [argv[i], argv[i + 1]];
    if (value === undefined) throw new Stop(`${name} needs a value\n${USAGE}`);
    if (name === '--phrases') args.phrases = value;
    else if (name === '--out') args.out = value;
    else if (name === '--max-chars') args.maxChars = Number(value);
    else if (PASSED_ON.has(name)) args.passed.push(name, value);
    else throw new Stop(`unknown option ${name}\n${USAGE}`);
  }
  if (args.phrases === undefined) throw new Stop(`--phrases is needed\n${USAGE}`);
  if (!Number.isInteger(args.maxChars) || args.maxChars < 1) throw new Stop('--max-chars is a whole number above 0');
  return args;
}

const slashes = (file) => file.trim().replace(/\\/g, '/').replace(/^\.\//, '');

function readPhrases(file) {
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  if (/[\u0000\uFFFD]/.test(text)) throw new Stop(`${file} is not UTF-8: save it as UTF-8`);
  const phrases = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (line.trim() === '' || line.startsWith('#')) return;
    const [query, files, ...rest] = line.split('\t');
    if (files === undefined || files.trim() === '' || query.trim() === '' || rest.length > 0) {
      throw new Stop(`${file}:${i + 1}: expected the query, one tab, and the file of the wanted topic`);
    }
    phrases.push({ at: `${file}:${i + 1}`, query: query.trim(), wanted: files.split('|').map(slashes) });
  });
  if (phrases.length === 0) throw new Stop(`${file} has no phrases`);
  return phrases;
}

/** Runs dita-search; exit 1 means that a topic was not read, which the report says. */
function search(command, args) {
  const cli = path.join(root, 'packages', 'dita-search', 'dist', 'cli.js');
  if (!fs.existsSync(cli)) throw new Stop(`${cli} is missing: run npm run build first`);
  const started = process.hrtime.bigint();
  const r = spawnSync(process.execPath, [cli, command, ...args], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const seconds = Number(process.hrtime.bigint() - started) / 1e9;
  if (r.status !== 0 && r.status !== 1) throw new Stop(`dita-search ${command} failed: ${r.stderr || r.error}`);
  return { seconds, incomplete: r.status === 1, stderr: r.stderr };
}

const at = (sorted, share) => sorted[Math.max(0, Math.ceil(share * sorted.length) - 1)];
const cell = (value) => String(value).replace(/\|/g, '\\|');

function measure(args, work) {
  const phrases = readPhrases(args.phrases);
  const indexFile = path.join(work, 'index.json');
  const chunksFile = path.join(work, 'chunks.jsonl');
  const indexed = search('index', [...args.passed, '--out', indexFile]);
  search('chunks', [...args.passed, '--out', chunksFile, '--max-chars', String(args.maxChars)]);

  const { SearchIndex } = require(path.join(root, 'packages', 'dita-search', 'dist', 'index.js'));
  const saved = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
  const index = SearchIndex.fromJSON(saved);

  // A file name with a typing error would count as "not found" and lower the baseline without a word.
  const files = new Set(saved.docs.map((d) => d.file));
  for (const { at: where, wanted } of phrases) {
    const unknown = wanted.filter((f) => !files.has(f));
    if (unknown.length > 0) throw new Stop(`${where}: no text of ${unknown.join(', ')} is in the index (check the path, relative to the root)`);
  }

  const reused = new Map();
  const rows = phrases.map(({ at: where, query, wanted }) => {
    let result;
    try {
      result = index.query(query, { limit: index.size });
    } catch (err) {
      throw new Stop(`${where}: ${err.message}`);
    }
    // A hit is a block; the rank of a topic is its place among the files in the order their first hits come.
    const topics = [...new Set(result.hits.map((h) => h.file))];
    const topic = topics.findIndex((f) => wanted.includes(f)) + 1;
    const hit = result.hits.findIndex((h) => wanted.includes(h.file)) + 1;
    for (const h of result.hits.slice(0, 5)) if (h.reuse !== null) reused.set(`${h.file}:${h.line}`, h);
    const top = result.hits.slice(0, 5).map((h) => ({ file: h.file, line: h.line, score: h.score, topic: h.topic, section: h.section, breadcrumbs: h.breadcrumbs }));
    return { query, wanted, topic, hit, total: result.total, top };
  });
  const code = (text) => `\`${String(text).replace(/`/g, "'")}\``;
  const place = (h) => {
    const trails = (h.breadcrumbs ?? []).map((b) => [...b.path, ...h.section].join(' > '));
    if (trails.length === 0) return [h.topic, ...h.section].join(' > ');
    return [...new Set(trails)].join(' | ');
  };
  const failures = rows.filter((r) => r.topic === 0 || r.topic > 5);

  const recall = rows.filter((r) => r.topic > 0 && r.topic <= 5).length / rows.length;
  const mrr = rows.reduce((sum, r) => sum + (r.topic > 0 ? 1 / r.topic : 0), 0) / rows.length;
  const chunks = fs.readFileSync(chunksFile, 'utf8').split('\n').filter(Boolean).slice(1).map((l) => JSON.parse(l));
  const sizes = chunks.map((c) => c.text.length).sort((a, b) => a - b);
  const kinds = [...new Set(chunks.map((c) => c.kind))].sort().map((k) => `${k} ${chunks.filter((c) => c.kind === k).length}`);
  const built = saved.built;

  return [
    '# Search acceptance',
    '',
    `Built ${built.at} with dita-search ${built.search}, dita-text ${built.text}, core ${built.core}; Node ${process.versions.node} on ${os.platform()}.`,
    ...(indexed.incomplete ? ['', '**The index is incomplete, so these numbers are not of the whole project:**', '', indexed.stderr.trim()] : []),
    '',
    '## Ranking',
    '',
    `Phrases: ${rows.length}. Recall at 5: ${recall.toFixed(2)}. Mean reciprocal rank: ${mrr.toFixed(3)}. Both are of the topic rank.`,
    '',
    '| Query | Wanted | Topic rank | Hit rank | Hits |',
    '| --- | --- | --- | --- | --- |',
    ...rows.map((r) => `| ${cell(r.query)} | ${cell(r.wanted.join(', '))} | ${r.topic || 'not found'} | ${r.hit || 'not found'} | ${r.total} |`),
    '',
    '## Failures to look at',
    '',
    'Phrases whose wanted topic did not come in the first five. The top hits say what came instead and where each sits:',
    'a synonym or a word form that did not match shows text that is near but not there, a long block that ranks low is',
    'below a shorter block with the query word, single-character Chinese noise is unrelated blocks that share one',
    'character, and a wrong publication is the same text under another map or place (the breadcrumb says which).',
    '',
    ...(failures.length === 0
      ? ['None.']
      : failures.flatMap((r) => [
          `- ${code(r.query)} — wanted ${code(r.wanted.join(', '))}, topic rank ${r.topic || 'not found'}.`,
          ...(r.top.length === 0
            ? ['  - no hits']
            : r.top.map((h) => `  - ${code(`${h.file}:${h.line}`)} score ${h.score}: ${cell(place(h))}`)),
        ])),
    '',
    '## Index',
    '',
    `Time: ${indexed.seconds.toFixed(1)} s. Size: ${fs.statSync(indexFile).size} bytes. Blocks: ${index.size}. Files: ${files.size}.`,
    '',
    '## Chunks',
    '',
    sizes.length === 0
      ? 'None.'
      : `${sizes.length} chunks; characters: median ${at(sizes, 0.5)}, p90 ${at(sizes, 0.9)}, max ${sizes[sizes.length - 1]}. Over ${args.maxChars}: ${sizes.filter((n) => n > args.maxChars).length}. Kinds: ${kinds.join(', ')}.`,
    '',
    '## Reused text to check by hand',
    '',
    'Open each: the first place should be where a reader sees the text, the second where a writer wrote it.',
    '',
    ...(reused.size === 0 ? ['None among the first five hits of the phrases.'] : [...reused.values()].slice(0, 10).map((h) => `- ${h.file}:${h.line} → ${h.reuse.file}:${h.reuse.line}: ${h.snippet}`)),
    '',
  ].join('\n');
}

function main(argv) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'dita-accept-'));
  try {
    const args = parseArgs(argv);
    const report = measure(args, work);
    if (args.out === undefined) process.stdout.write(report);
    else fs.writeFileSync(args.out, report);
    return 0;
  } catch (err) {
    console.error(err instanceof Stop || err.code === 'ENOENT' ? err.message : err.stack);
    return 2;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

process.exitCode = main(process.argv.slice(2));
