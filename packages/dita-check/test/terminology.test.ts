import * as assert from 'node:assert';
import { CHECK_OPTIONS } from '../src/check';
import { resolve } from 'node:path';
import type { FeedRecord } from 'dita-text';
import type { CheckResult, Finding } from '../src/check';
import { applyBaseline, createBaseline } from '../src/baseline';
import { formatJson, formatText } from '../src/format';
import { formatGithub, formatGitlab } from '../src/report';
import { matchTerms, parseTerms, TERMINOLOGY_CATEGORY, TermsError, type TermRule } from '../src/terminology';
import { loadTerms } from '../src/termsFile';

const record = (text: string, lang: string | null = 'en-US', file = 'a.dita', line = 3): FeedRecord => ({
  file,
  line,
  element: 'p',
  lang,
  text,
});

const rule = (over: Partial<TermRule> = {}): TermRule => ({
  lang: 'en',
  forbidden: ['click on'],
  use: 'click',
  case: false,
  allow: [],
  severity: 'warning',
  ...over,
});

const file = resolve('/work/repo/terms.json');

describe('parseTerms', () => {
  it('reads a list of rules with their defaults', () => {
    const rules = parseTerms(
      '\uFEFF' +
        JSON.stringify([
          { lang: 'en', forbidden: ['click on', 'clicks on'], use: 'click' },
          { lang: 'zh', forbidden: '登陆', use: '登录', allow: ['登陆舰'], case: true, severity: 'error' },
        ]),
      file,
    );
    assert.deepStrictEqual(rules, [
      { lang: 'en', forbidden: ['click on', 'clicks on'], use: 'click', case: false, allow: [], severity: 'warning' },
      { lang: 'zh', forbidden: ['登陆'], use: '登录', case: true, allow: ['登陆舰'], severity: 'error' },
    ]);
  });

  it('rejects what it cannot trust, naming the file and the rule', () => {
    const bad = (value: unknown | string, message: RegExp): void =>
      assert.throws(
        () => parseTerms(typeof value === 'string' ? value : JSON.stringify(value), file),
        (e: unknown) => e instanceof TermsError && e.message.startsWith(`${file}: `) && message.test(e.message),
      );
    bad('{ nope', /not valid JSON/);
    bad({}, /must be a list of rules/);
    assert.deepStrictEqual(parseTerms('[]', file), []);
    bad([5], /rules\[0\] must be an object/);
    bad([{ lang: 'en', forbidden: ['x'], use: 'y', extra: 1 }], /rules\[0\]: unknown key "extra"/);
    bad([{ forbidden: ['x'], use: 'y' }], /rules\[0\]\.lang/);
    bad([{ lang: 'en', use: 'y' }], /rules\[0\]\.forbidden is missing/);
    bad([{ lang: 'en', forbidden: [], use: 'y' }], /rules\[0\]\.forbidden must not be empty/);
    bad([{ lang: 'en', forbidden: ['x'], use: 'y' }, { lang: 'en', forbidden: [''], use: 'y' }], /rules\[1\]\.forbidden\[0\]/);
    bad([{ lang: 'en', forbidden: ['x'], use: '' }], /rules\[0\]\.use/);
    bad([{ lang: 'en', forbidden: ['x'], use: 'y', case: 'yes' }], /rules\[0\]\.case/);
    bad([{ lang: 'en', forbidden: ['x'], use: 'y', allow: [3] }], /rules\[0\]\.allow\[0\]/);
    bad([{ lang: 'en', forbidden: ['x'], use: 'y', severity: 'info' }], /rules\[0\]\.severity/);
  });

  it('names a file it cannot read', () => {
    assert.throws(() => loadTerms(resolve('/no/such/terms.json')), (e: unknown) => e instanceof TermsError && /terms\.json/.test(e.message));
  });
});

describe('an allowed phrase that is the forbidden form', () => {
  const load = (over: Record<string, unknown>): TermRule[] => parseTerms(JSON.stringify([{ lang: 'en', use: 'select', ...over }]), file);

  it('is an error, since the form would never be reported', () => {
    assert.throws(() => load({ forbidden: 'choose', allow: 'choose' }), /rules\[0\]\.allow\[0\] matches forbidden\[0\] itself/);
    assert.throws(() => load({ forbidden: ['pick', 'Choose'], allow: ['choose wisely', 'CHOOSE'] }), /allow\[1\] matches forbidden\[1\]/);
  });

  it('is kept when it is longer, or another spelling under "case": true', () => {
    assert.strictEqual(load({ forbidden: 'choose', allow: 'choose wisely' }).length, 1);
    assert.strictEqual(load({ forbidden: 'choose', allow: 'Choose', case: true }).length, 1);
  });
});

describe('matchTerms', () => {
  it('ignores case by default, matches whole words, and names the rule and replacement', () => {
    const rules = [rule({ forbidden: ['click on', 'clicks on', 'clicking on'] })];
    assert.deepStrictEqual(matchTerms([record('Click on OK.')], rules), [
      { file: 'a.dita', line: 3, severity: 'warning', category: TERMINOLOGY_CATEGORY, message: 'Use "click" instead of "click on"' },
    ]);
    assert.deepStrictEqual(matchTerms([record('Clicks on OK.')], rules)[0].message, 'Use "click" instead of "clicks on"');
    for (const text of ['click onto', 'reclick on', 'clicked on']) assert.deepStrictEqual(matchTerms([record(text)], rules), [], text);
  });

  it('matches a case-sensitive rule exactly', () => {
    const rules = [rule({ forbidden: ['Javascript'], use: 'JavaScript', case: true })];
    assert.strictEqual(matchTerms([record('Use Javascript.')], rules).length, 1);
    assert.deepStrictEqual(matchTerms([record('Use javascript.')], rules), []);
  });

  it('matches Han terms as substrings and skips an allow phrase that holds the term', () => {
    const rules = [rule({ lang: 'zh', forbidden: ['登陆'], use: '登录', allow: ['登陆舰', '登陆作战'], severity: 'error' })];
    const findings = matchTerms([record('请登录后访问登陆舰和登陆作战，不要登陆。', 'zh-CN', 'zh.dita', 5)], rules);
    assert.deepStrictEqual(findings, [
      { file: 'zh.dita', line: 5, severity: 'error', category: TERMINOLOGY_CATEGORY, message: 'Use "登录" instead of "登陆"' },
    ]);
    assert.strictEqual(matchTerms([record('登陆登陆', 'zh-CN')], rules)[0].message, 'Use "登录" instead of "登陆" (2 times)');
  });

  it('does not let Han neighbours block a Latin term in mixed text', () => {
    const rules = [rule()];
    assert.strictEqual(matchTerms([record('请click on按钮', 'en-US')], rules).length, 1);
    assert.strictEqual(matchTerms([record('请 click on 按钮', 'en-US')], rules).length, 1);
  });

  it('NFKC-normalises fullwidth forms of text and terms', () => {
    const rules = [rule({ forbidden: ['click on'] })];
    assert.strictEqual(matchTerms([record('ｃｌｉｃｋ　ｏｎ')], rules).length, 1);
    const full = [rule({ forbidden: ['ｃｌｉｃｋ　ｏｎ'] })];
    assert.strictEqual(matchTerms([record('click on')], full).length, 1);
  });

  it('matches a rule only on blocks of its language', () => {
    const en = [rule({ lang: 'en' })];
    const zh = [rule({ lang: 'zh' })];
    assert.strictEqual(matchTerms([record('click on', 'en')], en).length, 1);
    assert.strictEqual(matchTerms([record('click on', 'en-US')], en).length, 1);
    assert.strictEqual(matchTerms([record('click on', 'en-US')], zh).length, 0);
    assert.strictEqual(matchTerms([record('click on', 'zh-CN')], zh).length, 1);
    assert.strictEqual(matchTerms([record('click on', null)], en).length, 0);
  });

  it('gives one finding per block and rule, with the count only when above one, and keeps rule order', () => {
    const rules = [
      rule({ forbidden: ['click on', 'clicks on'] }),
      rule({ forbidden: ['please'], use: '(remove)' }),
    ];
    const findings = matchTerms([record('Click on A, then clicks on B, please.')], rules);
    assert.deepStrictEqual(
      findings.map((f) => f.message),
      ['Use "click" instead of "click on", "clicks on" (2 times)', 'Use "(remove)" instead of "please"'],
    );
    assert.strictEqual(matchTerms([record('click on and click on')], [rules[0]])[0].message, 'Use "click" instead of "click on" (2 times)');
  });

  it('skips matches inside URLs, including a bare domain, and still matches prose after one', () => {
    const rules = [rule({ forbidden: ['master'], use: 'main', case: true })];
    assert.deepStrictEqual(matchTerms([record('See https://example.com/master/guide.')], rules), []);
    assert.deepStrictEqual(matchTerms([record('Stored at github.com/master/project.')], rules), []);
    const findings = matchTerms([record('See https://example.com/guide; master is better.')], rules);
    assert.strictEqual(findings.length, 1);
    assert.deepStrictEqual(matchTerms([record('Open plugin.xml and master the file.')], rules).length, 1);
  });

  it('uses the default severity warning, and a rule may be an error', () => {
    const findings = matchTerms([record('click on')], [rule({ severity: 'error' })]);
    assert.strictEqual(findings[0].severity, 'error');
    assert.strictEqual(matchTerms([record('click on')], [rule()])[0].severity, 'warning');
  });

  it('reports the file and line of the feed record, and nothing for a block none of the rules match', () => {
    const findings = matchTerms([record('Nothing here.', 'en-US', 'b.dita', 9)], [rule()]);
    assert.deepStrictEqual(findings, []);
    assert.deepStrictEqual(matchTerms([record('Click on.', 'en-US', 'b.dita', 9)], [rule()])[0].file, 'b.dita');
  });
});

describe('terminology findings in the report formats and the baseline', () => {
  const finding: Finding = {
    file: 'topics/a.dita',
    line: 7,
    severity: 'warning',
    category: TERMINOLOGY_CATEGORY,
    message: 'Use "click" instead of "click on"',
  };
  const result: CheckResult = {
    root: resolve('/work/repo'),
    maps: ['guide.ditamap'],
    findings: [finding],
    refused: [],
  };
  const where = { base: resolve('/work/repo') };

  it('prints the category in the text and JSON reports', () => {
    assert.deepStrictEqual(formatText(result), [
      'topics/a.dita:7: warning: Use "click" instead of "click on" [terminology]',
      '1 issue: 1 warning',
    ]);
    assert.deepStrictEqual(JSON.parse(formatJson(result)).findings, [finding]);
  });

  it('appears in the GitHub and GitLab reports', () => {
    const github = formatGithub(result, where);
    assert.match(github[0], /^::warning file=topics\/a\.dita,line=7,title=terminology::Use "click" instead of "click on"$/);
    const [gitlab] = JSON.parse(formatGitlab(result, where)) as Array<Record<string, unknown>>;
    assert.strictEqual(gitlab.check_name, 'terminology');
    assert.strictEqual(gitlab.description, finding.message);
    assert.strictEqual(gitlab.severity, 'minor');
  });

  it('keeps a finding known when it moves to another line, and counts repeats by file and message', () => {
    const baseline = createBaseline([finding]);
    assert.deepStrictEqual(baseline.findings, [
      { file: 'topics/a.dita', category: 'terminology', message: finding.message, count: 1 },
    ]);
    assert.deepStrictEqual(applyBaseline([{ ...finding, line: 70 }], baseline).fresh, []);
    const second = { ...finding, line: 12 };
    assert.deepStrictEqual(applyBaseline([finding, second], baseline).fresh, [second]);
  });
});

describe('URL limits', () => {
  it('reads Chinese written against a URL', () => {
    const rules = [rule({ lang: 'zh', forbidden: ['登陆'], use: '登录' })];
    for (const text of ['详见https://a.com。然后登陆系统', '见www.a.com，然后登陆']) {
      assert.strictEqual(matchTerms([record(text, 'zh')], rules).length, 1, text);
    }
  });

  it('does not take a dotted name for a URL', () => {
    for (const word of ['asp.net', 'Socket.io', 'array.toString', 'build.config']) {
      assert.strictEqual(matchTerms([record(`Use ${word} here`)], [rule({ forbidden: [word] })]).length, 1, word);
    }
  });
});

describe('wrapped Han text', () => {
  it('matches a word that a source line break splits', () => {
    const rules = [rule({ lang: 'zh', forbidden: ['登陆'], use: '登录' })];
    assert.strictEqual(matchTerms([record('请登 陆系统', 'zh')], rules).length, 1);
  });
});

describe('omitted inline code', () => {
  it('does not match a phrase across the mark', () => {
    assert.deepStrictEqual(matchTerms([record('click \uFFFC on the icon')], [rule()]), []);
  });
});

describe('overlapping matches', () => {
  it('counts an occurrence once, as the longest form', () => {
    const [finding] = matchTerms([record('click on it')], [rule({ forbidden: ['click', 'click on'], use: 'select' })]);
    assert.strictEqual(finding.message, 'Use "select" instead of "click on"');
  });

  it('finds an occurrence that overlaps a rejected one', () => {
    assert.strictEqual(matchTerms([record('ba a a')], [rule({ forbidden: ['a a'], use: 'x' })]).length, 1);
  });
});

describe('a rule and its replacement', () => {
  it('does not report a replacement that holds the forbidden form', () => {
    const rules = [rule({ forbidden: ['log'], use: 'log in' })];
    assert.deepStrictEqual(matchTerms([record('Please log in.')], rules), []);
    assert.strictEqual(matchTerms([record('Please log now.')], rules).length, 1);
  });

  it('rejects a forbidden form that matches the replacement', () => {
    const text = (extra: object) => JSON.stringify([{ lang: 'en', forbidden: 'Javascript', use: 'JavaScript', ...extra }]);
    assert.throws(() => parseTerms(text({}), file), /matches "use" itself.*"case": true/);
    assert.strictEqual(parseTerms(text({ case: true }), file).length, 1);
  });
});

describe('characters that look the same', () => {
  it('reads a typographic apostrophe as a plain one, in text and in terms', () => {
    assert.strictEqual(matchTerms([record('don\u2019t do it')], [rule({ forbidden: ["don't"], use: 'do not' })]).length, 1);
    assert.strictEqual(matchTerms([record("don't do it")], [rule({ forbidden: ['don\u2019t'], use: 'do not' })]).length, 1);
  });

  it('ignores a soft hyphen', () => {
    assert.strictEqual(matchTerms([record('web\u00ADsite')], [rule({ forbidden: ['website'], use: 'site' })]).length, 1);
  });
});

describe('blocks with no language', () => {
  it('are counted in the report', () => {
    const scope = { files: 1, checks: CHECK_OPTIONS, orphans: false, filtered: false, terms: true, termsSkipped: 2 };
    const report = formatText({ root: '/r', maps: ['m.ditamap'], findings: [], refused: [], scope });
    assert.match(report.join('\n'), /not checked: .*terms in 2 blocks with no xml:lang/);
  });
});

describe('invisible characters', () => {
  it('do not hide a forbidden term', () => {
    for (const hidden of ['\u00AD', '\u200B', '\u200C', '\u200D', '\uFEFF']) {
      assert.strictEqual(matchTerms([record(`Cli${hidden}ck on OK.`)], [rule()]).length, 1);
      assert.strictEqual(matchTerms([record(`请登${hidden}陆。`, 'zh-CN')], [rule({ lang: 'zh', forbidden: ['登陆'], use: '登录' })]).length, 1);
    }
  });
});

describe('word edges of an allowed phrase', () => {
  it('does not let a Latin phrase cover a term from inside another word', () => {
    const rules = [rule({ forbidden: ['click'], use: 'select', allow: ['to click'] })];
    assert.strictEqual(matchTerms([record('An auto click happens.')], rules).length, 1);
    assert.deepStrictEqual(matchTerms([record('Press to click.')], rules), []);
  });

  it('still covers a Han phrase inside a run of characters', () => {
    const rules = [rule({ lang: 'zh', forbidden: ['登陆'], use: '登录', allow: ['登陆舰'] })];
    assert.deepStrictEqual(matchTerms([record('在登陆舰上', 'zh-CN')], rules), []);
  });
});
