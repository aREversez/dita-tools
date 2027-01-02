import * as assert from 'node:assert';
import { formatMessage, MESSAGE_TEMPLATES } from '@dita-viewer/core';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyBaseline, BaselineError, createBaseline, loadBaseline, parseBaseline, serializeBaseline } from '../src/baseline';
import type { Finding } from '../src/check';

const msg = (code: keyof typeof MESSAGE_TEMPLATES, arg: string) => ({ code, args: [arg] });

const f = (file: string, line: number, category: Finding['category'], message: string, severity: Finding['severity'] = 'error'): Finding => ({
  file,
  line,
  severity,
  category,
  message,
});

const broken = (line: number, file = 'a.dita'): Finding => f(file, line, 'missing-reference', 'Referenced topic not found: x.dita');
const other = f('b.dita', 4, 'undefined-key', 'Key reference "k" does not match any key definition');

describe('createBaseline', () => {
  it('records what a finding is, without its line or its severity, and counts repeats', () => {
    const b = createBaseline([broken(3), broken(9), other]);
    assert.deepStrictEqual(b, {
      version: 1,
      findings: [
        { file: 'a.dita', category: 'missing-reference', message: 'Referenced topic not found: x.dita', count: 2 },
        { file: 'b.dita', category: 'undefined-key', message: 'Key reference "k" does not match any key definition', count: 1 },
      ],
    });
  });

  it('does not depend on the order the findings come in', () => {
    assert.strictEqual(serializeBaseline(createBaseline([other, broken(9), broken(3)])), serializeBaseline(createBaseline([broken(3), broken(9), other])));
  });
});

describe('serializeBaseline', () => {
  it('is JSON that ends in a newline, so that a diff of the file shows one line per entry change', () => {
    const text = serializeBaseline(createBaseline([other]));
    assert.ok(text.endsWith('}\n'));
    assert.deepStrictEqual(JSON.parse(text), createBaseline([other]));
    assert.ok(!/"line"|"severity"/.test(text), 'a line number would make the file change whenever someone edits above a finding');
  });

  it('is stable: writing what was read gives the same text', () => {
    const text = serializeBaseline(createBaseline([broken(1), other]));
    assert.strictEqual(serializeBaseline(parseBaseline(text, 'b.json')), text);
  });
});

describe('applyBaseline', () => {
  const baseline = createBaseline([broken(3), other]);

  it('keeps covering a filtered link recorded before its message named the filters', () => {
    const before = f('a.dita', 4, 'unreferenced-link', formatMessage(msg('ref.linkNotInMap', 'b.dita')), 'warning');
    const after = f('a.dita', 4, 'unreferenced-link', formatMessage(msg('ref.linkFiltered', 'b.dita')), 'warning');
    assert.deepStrictEqual(applyBaseline([after], createBaseline([before])), { fresh: [], known: 1, stale: 0 });
    // The other direction: a baseline written with a DITAVAL, then a run without it.
    assert.deepStrictEqual(applyBaseline([before], createBaseline([after])), { fresh: [], known: 1, stale: 0 });
    // Both wordings for one target are one finding, so their counts add up.
    assert.deepStrictEqual(applyBaseline([after, after], createBaseline([before, after])), { fresh: [], known: 2, stale: 0 });
  });

  it('knows every finding that is in the baseline', () => {
    assert.deepStrictEqual(applyBaseline([broken(3), other], baseline), { fresh: [], known: 2, stale: 0 });
  });

  it('still knows a finding that moved to another line', () => {
    assert.deepStrictEqual(applyBaseline([broken(40), other], baseline).fresh, []);
  });

  it('does not care that the severity changed', () => {
    const warned = f('a.dita', 3, 'missing-reference', 'Referenced topic not found: x.dita', 'warning');
    assert.deepStrictEqual(applyBaseline([warned, other], baseline).fresh, []);
  });

  it('reports a finding that is not in the baseline', () => {
    const added = f('a.dita', 5, 'missing-reference', 'Referenced topic not found: y.dita');
    assert.deepStrictEqual(applyBaseline([broken(3), added, other], baseline), { fresh: [added], known: 2, stale: 0 });
  });

  it('reports an old finding in a file that was renamed, since it is a different file to the baseline', () => {
    assert.deepStrictEqual(applyBaseline([broken(3, 'renamed.dita'), other], baseline).fresh, [broken(3, 'renamed.dita')]);
  });

  it('reports only the extra occurrences when a known finding occurs more often, taking the later lines as the new ones', () => {
    const r = applyBaseline([broken(30), broken(3), other], baseline);
    assert.deepStrictEqual(r.fresh, [broken(30)]);
    assert.strictEqual(r.known, 2);
  });

  it('counts what the baseline lists and no longer occurs, so it can be cleaned up', () => {
    assert.deepStrictEqual(applyBaseline([other], baseline), { fresh: [], known: 1, stale: 1 });
    const two = createBaseline([broken(1), broken(2)]);
    assert.strictEqual(applyBaseline([broken(1)], two).stale, 1);
  });

  it('keeps the order of the findings it reports', () => {
    const a = f('a.dita', 1, 'undefined-key', 'new one');
    const z = f('z.dita', 1, 'undefined-key', 'another new one');
    assert.deepStrictEqual(applyBaseline([a, z], createBaseline([])).fresh, [a, z]);
  });
});

describe('parseBaseline', () => {
  const file = '/r/dita-check-baseline.json';
  const entry = { file: 'a.dita', category: 'missing-reference', message: 'm', count: 1 };
  const bad = (value: unknown | string, message: RegExp): void =>
    assert.throws(
      () => parseBaseline(typeof value === 'string' ? value : JSON.stringify(value), file),
      (e: unknown) => e instanceof BaselineError && e.message.startsWith(`${file}: `) && message.test(e.message),
    );

  it('reads what serializeBaseline writes', () => {
    const b = createBaseline([broken(1), other]);
    assert.deepStrictEqual(parseBaseline(serializeBaseline(b), file), b);
  });

  it('rejects, naming the file, what it cannot trust', () => {
    bad('{ nope', /not valid JSON/);
    bad([], /must be an object/);
    bad({ version: 2, findings: [] }, /version 2.*version 1/);
    bad({ version: 1 }, /findings/);
    bad({ version: 1, findings: [], extra: 1 }, /unknown key "extra"/);
    bad({ version: 1, findings: [{ ...entry, count: 0 }] }, /findings\[0\]\.count/);
    bad({ version: 1, findings: [{ ...entry, count: 1.5 }] }, /findings\[0\]\.count/);
    bad({ version: 1, findings: [{ file: 'a.dita', category: 'x', count: 1 }] }, /findings\[0\]\.message/);
    bad({ version: 1, findings: [{ ...entry, line: 3 }] }, /findings\[0\].*unknown key "line"/);
    bad({ version: 1, findings: [entry, entry] }, /findings\[1\].*twice/);
  });
});

describe('loadBaseline', () => {
  let tmp: string;
  beforeEach(() => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'dita-check-')));
  });
  afterEach(() => rmSync(tmp, { recursive: true, force: true }));

  it('reads a file, and names it when it is missing or wrong', () => {
    writeFileSync(join(tmp, 'b.json'), serializeBaseline(createBaseline([other])));
    assert.deepStrictEqual(loadBaseline(join(tmp, 'b.json')), createBaseline([other]));
    assert.throws(() => loadBaseline(join(tmp, 'absent.json')), (e: unknown) => e instanceof BaselineError && /absent\.json/.test(e.message));
  });
});

describe('parseBaseline of a file that starts with a byte order mark', () => {
  it('reads it: the mark is not part of the JSON', () => {
    const text = serializeBaseline(createBaseline([]));
    assert.deepStrictEqual(parseBaseline(`\uFEFF${text}`, 'b.json'), parseBaseline(text, 'b.json'));
  });
});
