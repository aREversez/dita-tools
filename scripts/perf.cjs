#!/usr/bin/env node
'use strict';

// npm run perf [-- --topics N --maps N --seed N --no-budget --keep]
//
// Makes a project from a seed (perf/generate.cjs) in a temporary folder, runs dita-check, dita-text and
// `dita-fix links` (a dry run) on it, and checks what they found against what the generator wrote: counts of files
// read, findings, records and repairs. The time of each run is printed, and fails the run only above the budget of
// perf/budgets.json, which is generous on purpose: a wall-clock limit that is tight fails on a busy runner and not
// on a tool that got slower. It is not part of `npm test` or `npm run verify`; the packages must be built.

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { generate, DEFAULTS } = require('./perf/generate.cjs');

const repo = path.resolve(__dirname, '..');
const cliOf = (pkg) => path.join(repo, 'packages', pkg, 'dist', 'cli.js');

function parseArgs(argv) {
  const options = { ...DEFAULTS, budget: true, keep: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--no-budget') options.budget = false;
    else if (a === '--keep') options.keep = true;
    else if (a === '--topics' || a === '--maps' || a === '--seed') {
      const value = Number(argv[++i]);
      if (!Number.isInteger(value) || value < 0) throw new Error(`${a} takes a whole number`);
      options[a.slice(2)] = value;
    } else throw new Error(`unknown option ${a}`);
  }
  return options;
}

/** A hash of every file under `dir`, by relative path and content: equal before and after means nothing was written. */
function treeHash(dir) {
  const hash = crypto.createHash('sha256');
  const walk = (folder) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) walk(full);
      else hash.update(path.relative(dir, full).split(path.sep).join('/')).update('\0').update(fs.readFileSync(full)).update('\0');
    }
  };
  walk(dir);
  return hash.digest('hex');
}

function run(pkg, args, cwd) {
  const started = process.hrtime.bigint();
  const r = spawnSync(process.execPath, [cliOf(pkg), ...args], { cwd, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
  const seconds = Number(process.hrtime.bigint() - started) / 1e9;
  if (r.error) throw r.error;
  return { code: r.status, out: r.stdout, err: r.stderr, seconds };
}

const sorted = (list) => [...list].sort();
const byKey = (object) => Object.fromEntries(Object.entries(object).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

function main() {
  const options = parseArgs(process.argv.slice(2));
  for (const pkg of ['dita-check', 'dita-text', 'dita-fix']) {
    if (!fs.existsSync(cliOf(pkg))) throw new Error(`${pkg} is not built: run npm run build first`);
  }
  const budgets = JSON.parse(fs.readFileSync(path.join(__dirname, 'perf', 'budgets.json'), 'utf8'));
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'dita-perf-'));
  const failures = [];
  const times = [];
  const expect = (what, actual, wanted) => {
    if (JSON.stringify(actual) !== JSON.stringify(wanted)) failures.push(`${what}: ${JSON.stringify(actual)}, expected ${JSON.stringify(wanted)}`);
  };

  try {
    const made = process.hrtime.bigint();
    const m = generate(dir, options);
    console.log(`project: ${m.topics} topics in ${m.maps} maps, ${m.files} files, seed ${m.seed} (made in ${(Number(process.hrtime.bigint() - made) / 1e9).toFixed(2)} s)`);
    const d = m.defects;
    const broken = d.moved.length + d.nowhere.length + d.ambiguous.length;
    const before = treeHash(dir);

    // dita-check: every file read once; the findings are the defects, and nothing else.
    const check = run('dita-check', ['main.ditamap', '--root', '.'], dir);
    times.push(['dita-check', check.seconds, 'check']);
    expect('dita-check exit code', check.code, 1);
    const lines = check.out.split('\n');
    const count = {};
    const missingIn = [];
    for (const line of lines) {
      const found = /^(\S+?):\d+: (?:error|warning|info): .* \[([a-z-]+)\]$/.exec(line);
      if (!found) continue;
      count[found[2]] = (count[found[2]] ?? 0) + 1;
      if (found[2] === 'missing-reference') missingIn.push(found[1]);
    }
    expect('dita-check findings by category', byKey(count), byKey({ 'missing-reference': broken, 'undefined-key': d.undefinedKeys.length, 'unreferenced-link': broken }));
    expect('dita-check files with a missing reference', sorted(missingIn), sorted([...d.moved, ...d.nowhere, ...d.ambiguous].map((x) => x.file)));
    expect('dita-check files read', (/^checked: (\d+) DITA files/m.exec(check.out) ?? [])[1], String(m.read));
    // The note of dita-check about dita-fix counts the same references that dita-fix counts below.
    expect('dita-check repair note', (/^note: (\d+) findings? (?:is|are) a? ?broken file references?/m.exec(check.out) ?? [])[1], String(broken));

    // dita-text: one record per block of text, the same feed on every run.
    const text = run('dita-text', ['--map', 'main.ditamap', '--root', '.'], dir);
    times.push(['dita-text', text.seconds, 'text']);
    expect('dita-text exit code', text.code, 0);
    const records = text.out.split('\n').filter((l) => l !== '');
    expect('dita-text format record', JSON.parse(records[0]), { format: 'dita-text', version: 1 });
    let malformed = 0;
    for (const line of records.slice(1)) {
      const r = JSON.parse(line);
      if (typeof r.file !== 'string' || typeof r.line !== 'number' || typeof r.element !== 'string' || typeof r.text !== 'string') malformed++;
    }
    expect('dita-text records that lack file, line, element or text', malformed, 0);
    expect('dita-text records', records.length - 1, m.textBlocks);
    const summary = /(\d+) text blocks from (\d+) topics; (\d+) references? filled in nothing/.exec(text.err) ?? [];
    expect('dita-text blocks, topics and unresolved references', summary.slice(1, 4), [String(m.textBlocks), String(m.topics + 1), String(d.undefinedKeys.length)]);
    const again = run('dita-text', ['--map', 'main.ditamap', '--root', '.'], dir);
    expect('dita-text output on a second run is the same', crypto.createHash('sha256').update(again.out).digest('hex'), crypto.createHash('sha256').update(text.out).digest('hex'));

    // dita-fix links, dry run: what it would repair and what it leaves, and nothing written.
    const fix = run('dita-fix', ['links', '--map', 'main.ditamap', '--root', '.', '--json'], dir);
    times.push(['dita-fix links', fix.seconds, 'fix']);
    expect('dita-fix exit code (references are left)', fix.code, 1);
    const plan = JSON.parse(fix.out);
    expect('dita-fix files scanned', plan.filesScanned, m.read);
    expect('dita-fix broken references and targets', [plan.brokenReferences, plan.brokenTargets], [broken, broken]);
    expect('dita-fix repairs', sorted(plan.fixes.map((f) => `${f.target} -> ${f.to} (${f.kind})`)), sorted(d.moved.map((x) => `${x.target} -> ${x.to} (unique)`)));
    expect('dita-fix leaves', sorted(plan.left.map((l) => `${l.target} ${l.kind} ${sorted(l.candidates).join(',')}`)), sorted([
      ...d.nowhere.map((x) => `${x.target} none `),
      ...d.ambiguous.map((x) => `${x.target} multiple ${sorted(x.candidates).join(',')}`),
    ]));
    expect('dita-fix dry run wrote nothing', treeHash(dir) === before, true);

    console.log('');
    for (const [name, seconds, key] of times) {
      const over = options.budget && seconds > budgets[key];
      console.log(`${name.padEnd(16)} ${seconds.toFixed(2).padStart(7)} s   ${options.budget ? `(budget ${budgets[key]} s)` : ''}${over ? '  OVER BUDGET' : ''}`);
      if (over) failures.push(`${name} took ${seconds.toFixed(2)} s, over the budget of ${budgets[key]} s`);
    }
  } finally {
    if (options.keep) console.log(`kept: ${dir}`);
    else removeTree(dir);
  }

  if (failures.length > 0) {
    console.error(`\n${failures.length} failed:`);
    for (const f of failures) console.error(`  ${f}`);
    return 1;
  }
  console.log('\nall counts as written');
  return 0;
}

/** A tree can be held open for a moment on Windows by the process that has just ended, so removal is tried again. */
function removeTree(dir) {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

if (require.main === module) {
  try {
    process.exitCode = main();
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 2;
  }
}

module.exports = { treeHash };
