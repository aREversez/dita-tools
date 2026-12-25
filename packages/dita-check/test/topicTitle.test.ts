import * as assert from 'node:assert';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyBaseline, createBaseline, serializeBaseline } from '../src/baseline';
import { check } from '../src/check';
import { exitCodeFor } from '../src/exitCodes';
import { formatJson, formatText } from '../src/format';
import { formatGitlab } from '../src/report';

describe('topicTitle in the JSON report', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'dita-check-title-'));
    const put = (name: string, text: string): void => writeFileSync(join(dir, name), text);
    const xref = '<body><p><xref href="gone.dita">x</xref></p></body>';
    put('guide.ditamap', '<map class="- map/map "><title class="- topic/title ">手册</title><topicref class="- map/topicref " href="a.dita"/><topicref class="- map/topicref " href="bad.dita"/></map>');
    put('a.dita', `<topic class="- topic/topic " id="a"><title class="- topic/title ">安装指南</title><body class="- topic/body "><p class="- topic/p "><xref class="- topic/xref " href="gone.dita">x</xref></p></body></topic>`);
    put('bad.dita', `<topic id="b"><title>坏文件</title>${xref}`);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('adds the title last, and leaves it out for a malformed file', async () => {
    const result = await check(join(dir, 'guide.ditamap'), { root: dir });
    const json = JSON.parse(formatJson(result)) as { findings: Array<Record<string, unknown>> };
    const good = json.findings.find((f) => f.file === 'a.dita');
    const bad = json.findings.find((f) => f.file === 'bad.dita');
    assert.ok(good && bad, JSON.stringify(json.findings));
    assert.strictEqual(good.topicTitle, '安装指南');
    assert.deepStrictEqual(Object.keys(good), ['file', 'line', 'severity', 'category', 'message', 'topicTitle']);
    assert.ok(!('topicTitle' in bad));
    // Everything but the added field is what it was, in the same order.
    assert.deepStrictEqual(json.findings.map(({ topicTitle: _, ...f }) => f), result.findings);
  });

  it('leaves the baseline, the exit code, the text and the GitLab report alone', async () => {
    const result = await check(join(dir, 'guide.ditamap'), { root: dir });
    const before = serializeBaseline(createBaseline(result.findings));
    const exit = exitCodeFor(result.findings, 'error');
    formatJson(result);
    assert.strictEqual(serializeBaseline(createBaseline(result.findings)), before);
    assert.strictEqual(applyBaseline(result.findings, createBaseline(result.findings)).fresh.length, 0);
    assert.strictEqual(exitCodeFor(result.findings, 'error'), exit);
    assert.ok(!formatText(result).join('\n').includes('安装指南'));
    assert.ok(!formatGitlab(result, { base: dir }).includes('安装指南'));
  });
});
