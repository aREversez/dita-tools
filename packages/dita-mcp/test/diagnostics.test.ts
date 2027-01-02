import * as assert from 'node:assert';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import type { ListFolder } from 'dita-refactor';
import { loadConfig, type Config } from '../src/config';
import { projectDiagnostics } from '../src/diagnostics';
import { findUnreferenced, type UnreferencedArgs } from '../src/unreferenced';
import { fixture, projectConfig, projectDir } from './fixtures';

const HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';
const topic = (id: string, body = ''): string =>
  `${HEAD}<topic class="- topic/topic " id="${id}"><title class="- topic/title ">${id}</title>${body}</topic>\n`;
const map = (...refs: string[]): string =>
  `${HEAD}<map class="- map/map "><title class="- topic/title ">G</title>\n${refs.join('\n')}\n</map>\n`;
const ref = (href: string, extra = ''): string => `<topicref class="- map/topicref " href="${href}"${extra}/>`;
const ditaval = (rules = ''): string => `${HEAD}<val>${rules}</val>\n`;

const project = (files: Record<string, string>, config?: unknown): string => {
  const dir = mkdtempSync(join(tmpdir(), 'dita-diagnostics-'));
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), content);
  }
  if (config !== undefined) writeFileSync(join(dir, 'dita-check.json'), JSON.stringify(config));
  return dir;
};

const snapshot = (dir: string): Array<[string, string]> => {
  const out: Array<[string, string]> = [];
  const walk = (folder: string): void => {
    for (const entry of readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) walk(path);
      else out.push([path.slice(dir.length + 1), readFileSync(path, 'base64')]);
    }
  };
  walk(dir);
  return out;
};

describe('the project diagnostics tool', () => {
  it('summarizes the configured project without changing it', async () => {
    const before = snapshot(projectDir);
    const result = await projectDiagnostics({}, projectConfig(), projectDir);
    assert.deepStrictEqual(snapshot(projectDir), before, 'diagnostics must not write project files');

    assert.strictEqual(result.root, projectDir);
    assert.strictEqual(result.rootGuessed, undefined);
    assert.deepStrictEqual(result.config, { status: 'loaded', file: 'dita-check.json' });
    assert.deepStrictEqual(result.maps.configured, [{ map: 'guide.ditamap', status: 'analyzed' }]);
    assert.deepStrictEqual(result.maps.discovered, { count: 2, examples: ['guide.ditamap', 'keys.ditamap'], complete: true });
    assert.deepStrictEqual(result.filters, { count: 1, paths: ['admin.ditaval'], complete: true });
    assert.deepStrictEqual(result.inventory.project, { files: 10, dita: 4, maps: 2, other: 4, complete: true, unreadableFolders: 0 });
    assert.deepStrictEqual(result.inventory.reachable, { files: 6, topics: 3, maps: 2, resources: 1 });
    assert.deepStrictEqual(result.inventory.unreferenced, {
      total: 3,
      examples: ['dita-check.json', 'images/spare.png', 'orphan.dita'],
    });

    assert.strictEqual(result.analysis.status, 'complete');
    assert.strictEqual(result.analysis.runs?.length, 1);
    assert.deepStrictEqual(result.analysis.runs?.[0], { maps: ['guide.ditamap'], status: 'analyzed', findings: 2 });
    assert.strictEqual(result.analysis.findings?.total, 2);
    assert.deepStrictEqual(result.analysis.findings?.bySeverity, { error: 1, warning: 1, info: 0 });
    assert.deepStrictEqual(result.analysis.findings?.byCategory, { 'missing-reference': 1, 'unreferenced-link': 1 });
    assert.deepStrictEqual(result.analysis.findings?.examples[0], {
      file: 'install.dita',
      line: 9,
      severity: 'error',
      category: 'missing-reference',
      message: 'Referenced topic not found: missing.dita',
      topicTitle: 'Installation',
    });
    assert.deepStrictEqual(result.analysis.refused, { total: 0, examples: [] });
    assert.deepStrictEqual(result.analysis.unreadable, { total: 0, examples: [] });
    assert.deepStrictEqual(result.issues, []);
    assert.deepStrictEqual(result.notChecked, [
      {
        area: 'terminology',
        configured: false,
        reason: 'Terminology is checked by dita-check, not by project_diagnostics.',
      },
    ]);
    assert.deepStrictEqual(result.next.map((n) => n.tool), ['check', 'unreferenced', 'map_outline']);
    assert.strictEqual(result.next[0].args.severity, 'error');
    assert.strictEqual(result.warnings, undefined);
  });

  it('crawls maps sharing one DITAVAL together, so a cross-map link is not called unreferenced', async () => {
    const dir = project(
      {
        'a.ditamap': map(ref('a.dita')),
        'b.ditamap': map(ref('b.dita')),
        'a.dita': topic('a', '<p class="- topic/p "><xref class="- topic/xref " href="b.dita" format="dita"/></p>'),
        'b.dita': topic('b'),
        'shared.ditaval': ditaval('<prop att="audience" val="secret" action="exclude"/>'),
      },
      {
        root: '.',
        maps: [
          { map: 'a.ditamap', ditaval: 'shared.ditaval' },
          { map: 'b.ditamap', ditaval: 'shared.ditaval' },
        ],
      },
    );
    try {
      const result = await projectDiagnostics({}, loadConfig(join(dir, 'dita-check.json')), dir);
      assert.strictEqual(result.analysis.status, 'complete');
      assert.strictEqual(result.analysis.runs?.length, 1);
      assert.deepStrictEqual(result.analysis.runs?.[0].maps, ['a.ditamap', 'b.ditamap']);
      assert.strictEqual(result.analysis.findings?.total, 0);
      assert.strictEqual(result.inventory.reachable?.topics, 2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('runs maps with different DITAVALs separately, but judges unreferenced files without a DITAVAL', async () => {
    const dir = project(
      {
        'a.ditamap': map(ref('a.dita', ' audience="secret"')),
        'b.ditamap': map(ref('b.dita')),
        'a.dita': topic('a'),
        'b.dita': topic('b'),
        'a.ditaval': ditaval('<prop att="audience" val="secret" action="exclude"/>'),
        'b.ditaval': ditaval('<prop att="audience" val="other" action="exclude"/>'),
      },
      {
        root: '.',
        maps: [
          { map: 'a.ditamap', ditaval: 'a.ditaval' },
          { map: 'b.ditamap', ditaval: 'b.ditaval' },
        ],
      },
    );
    try {
      const config = loadConfig(join(dir, 'dita-check.json'));
      const result = await projectDiagnostics({}, config, dir);
      assert.strictEqual(result.analysis.status, 'complete');
      assert.strictEqual(result.analysis.runs?.length, 2);
      assert.deepStrictEqual(
        result.analysis.runs?.map((r) => [r.maps[0], r.ditaval]),
        [
          ['a.ditamap', 'a.ditaval'],
          ['b.ditamap', 'b.ditaval'],
        ],
      );
      assert.strictEqual(result.inventory.reachable?.topics, 2, 'reachability is judged without a DITAVAL');
      assert.ok(!result.inventory.unreferenced?.examples.includes('a.dita'), 'a topic hidden by a DITAVAL is not an orphan');
      assert.ok(!result.inventory.unreferenced?.examples.includes('b.dita'));

      const overridden = await projectDiagnostics({ root: dir, maps: ['a.ditamap', 'b.ditamap'], ditaval: 'a.ditaval' }, config, dir);
      assert.strictEqual(overridden.analysis.runs?.length, 1, 'one DITAVAL argument puts both maps in one run');
      assert.deepStrictEqual(
        overridden.maps.configured.map((m) => [m.map, m.ditaval]),
        [
          ['a.ditamap', 'a.ditaval'],
          ['b.ditamap', 'a.ditaval'],
        ],
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reports broken references and undefined keys by category and severity', async () => {
    const dir = project({
      'g.ditamap': map(ref('a.dita')),
      'a.dita': topic('a', '<p class="- topic/p "><xref class="- topic/xref " keyref="missing-key"/></p>'),
    });
    try {
      const result = await projectDiagnostics({ root: dir, maps: ['g.ditamap'] }, undefined, dir);
      assert.strictEqual(result.analysis.findings?.byCategory['undefined-key'], 1);
      assert.ok(result.analysis.findings?.examples.some((f) => f.category === 'undefined-key'));
      assert.ok(result.issues.some((i) => i.code === 'config-absent'));
      assert.deepStrictEqual(result.next.map((n) => n.tool), ['check', 'map_outline']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('works without a map or dita-check.json and points at a discovered map', async () => {
    const dir = project({ 'g.ditamap': map(ref('a.dita')), 'a.dita': topic('a') });
    try {
      const result = await projectDiagnostics({}, undefined, dir);
      assert.strictEqual(result.root, dir);
      assert.strictEqual(result.rootGuessed, true);
      assert.strictEqual(result.config.status, 'none');
      assert.deepStrictEqual(result.maps.configured, []);
      assert.deepStrictEqual(result.maps.discovered, { count: 1, examples: ['g.ditamap'], complete: true });
      assert.deepStrictEqual(result.inventory.project, { files: 2, dita: 1, maps: 1, other: 0, complete: true, unreadableFolders: 0 });
      assert.deepStrictEqual(result.analysis, { status: 'not_run' });
      assert.ok(result.issues.some((i) => i.code === 'config-absent'));
      assert.ok(result.issues.some((i) => i.code === 'no-maps'));
      assert.strictEqual(result.next[0].tool, 'map_outline');
      assert.deepStrictEqual(result.next[0].args, { root: dir, maps: [join(dir, 'g.ditamap')] });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('lets a call DITAVAL replace a broken config DITAVAL before it is checked', async () => {
    const dir = project(
      { 'g.ditamap': map(ref('a.dita')), 'a.dita': topic('a'), 'good.ditaval': ditaval() },
      { root: '.', maps: [{ map: 'g.ditamap', ditaval: 'missing.ditaval' }] },
    );
    try {
      const result = await projectDiagnostics(
        { root: dir, maps: ['g.ditamap'], ditaval: 'good.ditaval' },
        loadConfig(join(dir, 'dita-check.json')),
        dir,
      );
      assert.strictEqual(result.analysis.status, 'complete');
      assert.deepStrictEqual(result.maps.configured, [{ map: 'g.ditamap', ditaval: 'good.ditaval', status: 'analyzed' }]);
      assert.deepStrictEqual(result.issues, []);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reports missing or malformed configuration entries without losing the rest of the overview', async () => {
    const dir = project(
      {
        'g.ditamap': map(ref('a.dita')),
        'b.ditamap': map(ref('b.dita')),
        'a.dita': topic('a'),
        'b.dita': topic('b'),
        'bad.ditaval': '<val><prop',
      },
      { root: '.', maps: [{ map: 'g.ditamap' }, { map: 'b.ditamap', ditaval: 'bad.ditaval' }] },
    );
    try {
      const config = loadConfig(join(dir, 'dita-check.json'));
      const result = await projectDiagnostics({}, config, dir);
      assert.strictEqual(result.analysis.status, 'partial');
      assert.ok(result.issues.some((i) => i.code === 'ditaval-invalid'));
      assert.deepStrictEqual(
        result.maps.configured.map((m) => [m.map, m.status]),
        [
          ['g.ditamap', 'analyzed'],
          ['b.ditamap', 'skipped'],
        ],
      );
      assert.deepStrictEqual(result.analysis.runs?.map((r) => r.status), ['analyzed', 'skipped']);
      assert.ok(result.analysis.findings !== undefined, 'the valid map is still reported');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }

    const missingMapDir = project(
      { 'g.ditamap': map(ref('a.dita')), 'a.dita': topic('a') },
      { root: '.', maps: ['missing.ditamap', 'g.ditamap'] },
    );
    try {
      const result = await projectDiagnostics({}, loadConfig(join(missingMapDir, 'dita-check.json')), missingMapDir);
      assert.ok(result.issues.some((i) => i.code === 'map-missing'));
      assert.deepStrictEqual(
        result.maps.configured.map((m) => [m.map, m.status]),
        [
          ['missing.ditamap', 'skipped'],
          ['g.ditamap', 'analyzed'],
        ],
      );
      assert.strictEqual(result.analysis.status, 'partial');
    } finally {
      rmSync(missingMapDir, { recursive: true, force: true });
    }

    const missingDitavalDir = project(
      { 'g.ditamap': map(ref('a.dita')), 'a.dita': topic('a') },
      { root: '.', maps: [{ map: 'g.ditamap', ditaval: 'missing.ditaval' }] },
    );
    try {
      const result = await projectDiagnostics({}, loadConfig(join(missingDitavalDir, 'dita-check.json')), missingDitavalDir);
      assert.ok(result.issues.some((i) => i.code === 'ditaval-missing'));
      assert.deepStrictEqual(result.analysis, { status: 'not_run' });
      assert.strictEqual(result.maps.configured[0].status, 'skipped');
    } finally {
      rmSync(missingDitavalDir, { recursive: true, force: true });
    }

    const badConfigDir = project({ 'dita-check.json': '{not json' });
    try {
      assert.throws(() => loadConfig(join(badConfigDir, 'dita-check.json')), /not valid JSON/);
    } finally {
      rmSync(badConfigDir, { recursive: true, force: true });
    }
  });

  it('reports files refused by the root boundary as partial analysis', async () => {
    const repo = fixture('outside-root', 'repo');
    const result = await projectDiagnostics({ root: repo, maps: ['docs/guide.ditamap'] }, undefined, repo);
    assert.strictEqual(result.analysis.status, 'partial');
    assert.deepStrictEqual(result.analysis.refused, { total: 1, examples: ['../secret.dita'] });
    assert.ok(result.analysis.findings?.examples.some((f) => f.category === 'missing-reference' && f.file === 'docs/guide.ditamap'));
    assert.strictEqual(result.rootGuessed, undefined);
  });

  it('warns when a guessed root left a referenced file out', async () => {
    const dir = project({ 'docs/guide.ditamap': map(ref('../other.dita')), 'other.dita': topic('o') });
    try {
      const mapPath = join(dir, 'docs', 'guide.ditamap');
      const result = await projectDiagnostics({ maps: [mapPath] }, undefined, dir);
      assert.strictEqual(result.root, join(dir, 'docs'));
      assert.strictEqual(result.rootGuessed, true);
      assert.strictEqual(result.analysis.status, 'partial');
      assert.deepStrictEqual(result.analysis.refused, { total: 1, examples: ['../other.dita'] });
      assert.ok(result.warnings?.some((w) => /no repository was found above the map/.test(w)));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refuses a root outside the ceiling the server was given', async () => {
    const dir = project({ 'g.ditamap': map(ref('a.dita')), 'a.dita': topic('a'), 'narrow/.keep': '' });
    try {
      await assert.rejects(
        projectDiagnostics({ root: dir, maps: ['g.ditamap'] }, undefined, dir, { ceiling: join(dir, 'narrow') }),
        /outside what this server may read/,
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('crawls once for an unfiltered project and groups maps that share a DITAVAL', async () => {
    const core = createRequire(__filename)('@dita-viewer/core') as {
      crawlMaps: typeof import('@dita-viewer/core').crawlMaps;
      runCheckSet: typeof import('@dita-viewer/core').runCheckSet;
    };
    // The check run's crawls happen inside core's runCheckSet, one per DITAVAL group of the request; the
    // unfiltered crawl for unreferenced files still calls crawlMaps directly. Count both where they are
    // observable: the groups a runCheckSet call stands for, plus the direct crawlMaps calls.
    const crawlDescriptor = Object.getOwnPropertyDescriptor(core, 'crawlMaps');
    const runDescriptor = Object.getOwnPropertyDescriptor(core, 'runCheckSet');
    const originalCrawl = core.crawlMaps;
    const originalRun = core.runCheckSet;
    let calls = 0;
    Object.defineProperty(core, 'crawlMaps', {
      configurable: true,
      enumerable: true,
      value: (...args: Parameters<typeof import('@dita-viewer/core').crawlMaps>) => {
        calls++;
        return originalCrawl(...args);
      },
    });
    Object.defineProperty(core, 'runCheckSet', {
      configurable: true,
      enumerable: true,
      value: (...args: Parameters<typeof import('@dita-viewer/core').runCheckSet>) => {
        calls += new Set(args[0].maps.map((m) => m.ditaval ?? '')).size;
        return originalRun(...args);
      },
    });
    try {
      calls = 0;
      await projectDiagnostics({}, projectConfig(), projectDir);
      assert.strictEqual(calls, 1, 'no DITAVAL: one crawl, shared with check');

      const files: Record<string, string> = { 'shared.ditaval': ditaval() };
      const maps = Array.from({ length: 6 }, (_, i) => `m${i}.ditamap`);
      for (const [i, name] of maps.entries()) {
        files[name] = map(ref(`t${i}.dita`));
        files[`t${i}.dita`] = topic(`t${i}`);
      }
      const dir = project(files, {
        root: '.',
        maps: maps.map((name) => ({ map: name, ditaval: 'shared.ditaval' })),
      });
      try {
        calls = 0;
        const result = await projectDiagnostics({}, loadConfig(join(dir, 'dita-check.json')), dir);
        assert.strictEqual(result.analysis.runs?.length, 1);
        assert.strictEqual(calls, 2, 'one filtered crawl for all maps plus one unfiltered crawl for unreferenced files');
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    } finally {
      if (crawlDescriptor !== undefined) Object.defineProperty(core, 'crawlMaps', crawlDescriptor);
      else delete (core as { crawlMaps?: unknown }).crawlMaps;
      if (runDescriptor !== undefined) Object.defineProperty(core, 'runCheckSet', runDescriptor);
      else delete (core as { runCheckSet?: unknown }).runCheckSet;
    }
  });

  it('marks analysis partial when a reached file cannot be read', async () => {
    const dir = project({ 'g.ditamap': map(ref('bad.dita')) });
    mkdirSync(join(dir, 'bad.dita'));
    try {
      const result = await projectDiagnostics({ root: dir, maps: ['g.ditamap'] }, undefined, dir);
      assert.strictEqual(result.analysis.status, 'partial');
      assert.deepStrictEqual(result.analysis.unreadable?.examples, ['bad.dita']);
      assert.strictEqual(result.analysis.unreadable?.total, 1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('marks the project inventory incomplete when a folder cannot be read', async () => {
    const dir = project({ 'g.ditamap': map(ref('a.dita')), 'a.dita': topic('a'), 'locked/hidden.dita': topic('h') });
    const locked = join(dir, 'locked');
    const listFolder: ListFolder = (folder) => {
      if (resolve(folder) === resolve(locked)) {
        const err = Object.assign(new Error('permission denied'), { code: 'EACCES' });
        throw err;
      }
      return readdirSync(folder, { withFileTypes: true });
    };
    try {
      const result = await projectDiagnostics({ root: dir, maps: ['g.ditamap'] }, undefined, dir, { listFolder });
      assert.strictEqual(result.analysis.status, 'complete');
      assert.strictEqual(result.inventory.project?.complete, false);
      assert.strictEqual(result.inventory.project?.unreadableFolders, 1);
      assert.ok(result.warnings?.some((w) => /could not be read/.test(w)));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('respects disabled checks and reports terminology as configured but not checked', async () => {
    const config: Config = {
      ...projectConfig(),
      checks: { reportUnreferencedLinks: false },
      terms: [join(projectDir, 'terms.txt')],
      baseline: join(projectDir, 'baseline.json'),
      orphansIgnore: [join(projectDir, 'drafts')],
    };
    const result = await projectDiagnostics({}, config, projectDir);
    assert.deepStrictEqual(result.config.disabledChecks, ['reportUnreferencedLinks']);
    assert.strictEqual(result.analysis.findings?.byCategory['unreferenced-link'], undefined);
    assert.ok(result.warnings?.some((w) => /switched off/.test(w)));
    assert.ok(result.warnings?.some((w) => /orphans\.ignore/.test(w)));
    assert.ok(result.warnings?.some((w) => /baseline/.test(w)));
    assert.strictEqual(result.notChecked[0].configured, true);
    assert.match(result.notChecked[0].reason, /dita-check/);
  });

  it('keeps the number of examples small when there are many findings', async () => {
    const refs = Array.from({ length: 12 }, (_, i) => ref(`missing-${i}.dita`));
    const dir = project({ 'g.ditamap': map(...refs) });
    try {
      const result = await projectDiagnostics({ root: dir, maps: ['g.ditamap'] }, undefined, dir);
      assert.ok((result.analysis.findings?.total ?? 0) >= 12);
      assert.deepStrictEqual(result.analysis.findings?.examples.map((f) => f.category), ['missing-reference']);
      assert.ok((result.analysis.findings?.bySeverity.error ?? 0) >= 12);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('chooses one example per category, by severity and then frequency, up to five', async () => {
    const keydef = (keys: string, href: string): string =>
      `<keydef class="+ map/topicref mapgroup-d/keydef " keys="${keys}" href="${href}"/>`;
    const dir = project({
      'g.ditamap': map(
        keydef('k1', 'lib.dita'),
        keydef('k1', 'lib.dita'),
        ref('missing-1.dita'),
        ref('missing-2.dita'),
        ref('missing-3.dita'),
        ref('a.dita'),
        ref('b.dita'),
        ref('lib.dita'),
      ),
      'lib.dita': topic('lib', '<p class="- topic/p " id="present">hi</p>'),
      'a.dita': topic('a', '<p class="- topic/p "><xref class="- topic/xref " keyref="nope"/><image class="- topic/image " href="missing.png"/><p conref="lib.dita#missing"/></p>'),
      'b.dita': topic('a'),
    });
    try {
      const result = await projectDiagnostics({ root: dir, maps: ['g.ditamap'] }, undefined, dir);
      const findings = result.analysis.findings;
      assert.ok(findings);
      assert.deepStrictEqual(findings.byCategory, {
        'class-format': 1,
        'duplicate-id': 2,
        'duplicate-key': 2,
        'invalid-ref-topic-id': 1,
        'missing-reference': 3,
        'missing-resource': 1,
        'undefined-key': 1,
      });
      assert.deepStrictEqual(
        findings.examples.map((f) => f.category),
        ['missing-reference', 'duplicate-id', 'class-format', 'invalid-ref-topic-id', 'missing-resource'],
        'errors before warnings, then count descending, ties by category name ascending, capped at five',
      );
      assert.strictEqual(new Set(findings.examples.map((f) => f.category)).size, findings.examples.length);
      // The first finding of a category in crawl order, and the same shape as before.
      assert.strictEqual(findings.examples[0].message, 'Referenced topic not found: missing-1.dita');
      assert.strictEqual(findings.examples[1].file, 'a.dita');
      assert.deepStrictEqual(Object.keys(findings.examples[0]), ['file', 'line', 'severity', 'category', 'message', 'topicTitle']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('takes the first finding of a category in crawl order, also for the checks dita-check adds', async () => {
    const dir = project({
      'g.ditamap': map(ref('z.dita'), ref('a.dita')),
      'z.dita': topic('z', '<p class="- topic/p "><image class="- topic/image " href="pic.png" longdescref="missing-z.png"/></p>'),
      'a.dita': topic('a', '<p class="- topic/p "><image class="- topic/image " href="pic.png" longdescref="missing-a.png"/></p>'),
      'pic.png': 'x',
    });
    try {
      const result = await projectDiagnostics({ root: dir, maps: ['g.ditamap'] }, undefined, dir);
      const findings = result.analysis.findings;
      assert.ok(findings);
      assert.deepStrictEqual(findings.byCategory, { 'missing-resource': 2 });
      assert.deepStrictEqual(
        findings.examples.map((f) => [f.file, f.message]),
        [['z.dita', 'Referenced resource not found: missing-z.png']],
        'z.dita is crawled first even though a.dita sorts first by path',
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('puts a category with errors before more frequent warning categories', async () => {
    const keydef = (keys: string): string => `<keydef class="+ map/topicref mapgroup-d/keydef " keys="${keys}" href="a.dita"/>`;
    const dir = project({
      'g.ditamap': map(...['k1', 'k2', 'k3', 'k4', 'k5'].flatMap((k) => [keydef(k), keydef(k)]), ref('a.dita'), ref('missing.dita')),
      'a.dita': topic('a'),
    });
    try {
      const result = await projectDiagnostics({ root: dir, maps: ['g.ditamap'] }, undefined, dir);
      const findings = result.analysis.findings;
      assert.ok(findings);
      assert.deepStrictEqual(findings.byCategory, { 'duplicate-key': 10, 'missing-reference': 1 });
      assert.deepStrictEqual(
        findings.examples.map((f) => [f.severity, f.category]),
        [['error', 'missing-reference'], ['warning', 'duplicate-key']],
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('counts every .ditaval file but lists at most twenty', async () => {
    const names = Array.from({ length: 25 }, (_, i) => `f${String(i).padStart(2, '0')}.ditaval`);
    const dir = project({
      'g.ditamap': map(ref('a.dita')),
      'a.dita': topic('a'),
      ...Object.fromEntries(names.map((name) => [name, ditaval()])),
    });
    try {
      const result = await projectDiagnostics({ root: dir, maps: ['g.ditamap'] }, undefined, dir);
      assert.deepStrictEqual(result.filters, { count: 25, paths: names.slice(0, 20), complete: true });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('lists the .ditaval files the project walk found, with and without a config', async () => {
    const files = {
      'g.ditamap': map(ref('a.dita')),
      'a.dita': topic('a'),
      'top.ditaval': ditaval(),
      'brands/en.ditaval': ditaval('<prop att="audience" val="internal" action="exclude"/>'),
      'brands/deep/zh.ditaval': ditaval(),
      '.hidden/secret.ditaval': ditaval(),
    };
    const dir = project(files);
    try {
      const bare = await projectDiagnostics({ root: dir, maps: ['g.ditamap'] }, undefined, dir);
      assert.deepStrictEqual(bare.filters, {
        count: 3,
        paths: ['brands/deep/zh.ditaval', 'brands/en.ditaval', 'top.ditaval'],
        complete: true,
      });
      assert.deepStrictEqual(bare.maps.configured, [{ map: 'g.ditamap', status: 'analyzed' }], 'no pairing is guessed');
      assert.strictEqual(bare.analysis.runs?.length, 1);
      assert.strictEqual(bare.analysis.runs?.[0].ditaval, undefined);

      const withConfig = project(files, { root: '.', maps: [{ map: 'g.ditamap', ditaval: 'brands/en.ditaval' }] });
      try {
        const configured = await projectDiagnostics({}, loadConfig(join(withConfig, 'dita-check.json')), withConfig);
        assert.deepStrictEqual(configured.maps.configured, [
          { map: 'g.ditamap', ditaval: 'brands/en.ditaval', status: 'analyzed' },
        ]);
        assert.deepStrictEqual(configured.analysis.runs?.map((r) => [r.maps[0], r.ditaval]), [['g.ditamap', 'brands/en.ditaval']]);
        assert.deepStrictEqual(configured.filters, {
          count: 3,
          paths: ['brands/deep/zh.ditaval', 'brands/en.ditaval', 'top.ditaval'],
          complete: true,
        });
      } finally {
        rmSync(withConfig, { recursive: true, force: true });
      }

      const locked = join(dir, 'brands', 'deep');
      const listFolder: ListFolder = (folder) => {
        if (resolve(folder) === resolve(locked)) throw Object.assign(new Error('permission denied'), { code: 'EACCES' });
        return readdirSync(folder, { withFileTypes: true });
      };
      const partial = await projectDiagnostics({ root: dir, maps: ['g.ditamap'] }, undefined, dir, { listFolder });
      assert.strictEqual(partial.filters.complete, false);
      assert.deepStrictEqual(partial.filters.paths, ['brands/en.ditaval', 'top.ditaval']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps the partial-parse warning and omission of unreferenced files', async () => {
    const dir = project({
      'g.ditamap': map(ref('broken.dita')),
      'broken.dita': '<topic id="x"><xref href="child.dita">',
      'child.dita': topic('c'),
      'brand.ditaval': ditaval(),
    });
    try {
      const result = await projectDiagnostics({ root: dir, maps: ['g.ditamap'] }, undefined, dir);
      assert.strictEqual(result.inventory.unreferenced, undefined);
      assert.ok(!result.next.some((n) => n.tool === 'unreferenced'));
      assert.ok(result.warnings?.some((w) => /1 file is not well-formed XML/.test(w)));
      assert.ok(result.warnings?.some((w) => /inventory\.unreferenced is left out/.test(w)));
      assert.deepStrictEqual(result.filters, { count: 1, paths: ['brand.ditaval'], complete: true });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('counts what a skipped map reaches, so that its files are not called unreferenced', async () => {
    const dir = project(
      {
        'a.ditamap': map(ref('a.dita')),
        'b.ditamap': map(ref('b.dita')),
        'a.dita': topic('a'),
        'b.dita': topic('b'),
        'spare.png': 'x',
        'bad.ditaval': '<val><prop',
      },
      { root: '.', maps: ['a.ditamap', { map: 'b.ditamap', ditaval: 'bad.ditaval' }] },
    );
    try {
      const config = loadConfig(join(dir, 'dita-check.json'));
      const result = await projectDiagnostics({}, config, dir);
      assert.deepStrictEqual(result.inventory.unreferenced?.examples, ['dita-check.json', 'spare.png']);
      const next = result.next.find((n) => n.tool === 'unreferenced');
      assert.ok(next);
      const listed = await findUnreferenced(next.args as UnreferencedArgs, config, dir);
      assert.deepStrictEqual(listed.unreferenced.items, ['dita-check.json', 'spare.png']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('leaves unreferenced out when part of what the maps reach could not be followed', async () => {
    const cases: Array<[string, Record<string, string>, string[]]> = [
      ['a map that is not there', {}, ['g.ditamap', 'gone.ditamap']],
      ['a topic that does not parse', { 'broken.dita': '<topic id="x"><xref href="child.dita">' }, ['g.ditamap', 'h.ditamap']],
    ];
    for (const [what, extra, maps] of cases) {
      const dir = project({ 'g.ditamap': map(ref('a.dita')), 'h.ditamap': map(ref('broken.dita')), 'a.dita': topic('a'), 'child.dita': topic('c'), ...extra });
      try {
        const result = await projectDiagnostics({ root: dir, maps }, undefined, dir);
        assert.strictEqual(result.inventory.unreferenced, undefined, what);
        assert.ok(!result.next.some((n) => n.tool === 'unreferenced'), what);
        assert.ok(result.warnings?.some((w) => /inventory\.unreferenced is left out/.test(w)), what);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }

    const dir = project({ 'g.ditamap': map(ref('bad.dita')), 'child.dita': topic('c') });
    mkdirSync(join(dir, 'bad.dita'));
    try {
      const result = await projectDiagnostics({ root: dir, maps: ['g.ditamap'] }, undefined, dir);
      assert.strictEqual(result.inventory.unreferenced, undefined, 'a topic that cannot be read');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('counts the same unreferenced files as the call it suggests', async () => {
    const hidden = { 'node_modules/p/i.js': 'x', '.github/w.yml': 'x', '.editorconfig': 'x', 'temp/t.html': 'x' };
    const cases: Array<[string, Record<string, string>, string[]]> = [
      ['top-level build output', { 'dist/o.html': 'x', 'build/o.html': 'x' }, ['spare.png']],
      // A folder of that name further down is content, and the call cannot leave out the top one alone.
      ['a nested folder of the same name', { 'build/o.html': 'x', 'topics/build/b.dita': topic('b') }, ['build/o.html', 'spare.png', 'topics/build/b.dita']],
    ];
    for (const [what, extra, expected] of cases) {
      const dir = project({ 'g.ditamap': map(ref('a.dita')), 'a.dita': topic('a'), 'spare.png': 'x', ...hidden, ...extra });
      try {
        const result = await projectDiagnostics({ root: dir, maps: ['g.ditamap'] }, undefined, dir);
        const next = result.next.find((n) => n.tool === 'unreferenced');
        assert.ok(next, what);
        const listed = await findUnreferenced(next.args as UnreferencedArgs, undefined, dir);
        assert.deepStrictEqual(listed.unreferenced.items, expected, what);
        assert.strictEqual(result.inventory.unreferenced?.total, expected.length, what);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });
});
