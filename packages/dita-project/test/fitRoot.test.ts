import * as assert from 'node:assert';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fitRoot, type FittableScope, type ScopeArgs } from '../src/fitRoot';

// The rule, without a tool's own scope and crawl: both are stood in for, so what is held is only how the root
// grows. The tools' own tests run it with their real crawl.

interface Scope extends FittableScope {
  rootGuessed: boolean;
}

describe('fitRoot', () => {
  let tmp: string;
  let maps: string;
  let topics: string;
  beforeEach(() => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'dita-project-fit-')));
    maps = join(tmp, 'maps');
    topics = join(tmp, 'topics');
    mkdirSync(maps);
    mkdirSync(topics);
    writeFileSync(join(maps, 'guide.ditamap'), '<map/>');
    writeFileSync(join(topics, 'a.dita'), '<topic/>');
  });
  afterEach(() => rmSync(tmp, { recursive: true, force: true }));

  const resolveScope = (args: ScopeArgs, _config: { root?: string } | undefined, cwd: string): Scope => {
    const root = args.root !== undefined ? resolve(cwd, args.root) : maps;
    return { root, rootGuessed: false, entries: (args.maps ?? ['guide.ditamap']).map((m) => ({ map: resolve(root, m) })) };
  };

  /** A crawl that refuses what lies outside the root it was given, from a list of files the maps would name. */
  const crawling = (names: string[]) => {
    const calls: string[] = [];
    return {
      calls,
      crawlProject: async (scope: Scope) => {
        calls.push(scope.root);
        return { refused: names.filter((n) => !n.startsWith(scope.root + '/') && n !== scope.root) };
      },
    };
  };

  it('leaves the call alone when a root is named, by the call or by the config', async () => {
    const fake = crawling([join(topics, 'a.dita')]);
    const args = { root: tmp };
    assert.strictEqual(await fitRoot(args, undefined, tmp, { resolveScope, ...fake }), args);
    const bare: ScopeArgs = {};
    assert.strictEqual(await fitRoot(bare, { root: tmp }, tmp, { resolveScope, ...fake }), bare);
    assert.deepStrictEqual(fake.calls, []);
  });

  it('leaves the call alone when the scope cannot be resolved, so that the tool reports it in its own words', async () => {
    const fake = crawling([]);
    const args: ScopeArgs = {};
    const throwing = () => {
      throw new Error('no map');
    };
    assert.strictEqual(await fitRoot(args, undefined, tmp, { resolveScope: throwing, ...fake }), args);
  });

  it('leaves the call alone when the root is a repository', async () => {
    mkdirSync(join(maps, '.git'));
    const fake = crawling([join(topics, 'a.dita')]);
    const args: ScopeArgs = {};
    assert.strictEqual(await fitRoot(args, undefined, tmp, { resolveScope, ...fake }), args);
    assert.deepStrictEqual(fake.calls, []);
  });

  it('grows the root to the folder that holds what the maps name, and says that it is still a guess', async () => {
    const fake = crawling([join(topics, 'a.dita')]);
    const fitted = await fitRoot({}, undefined, tmp, { resolveScope, ...fake });
    assert.strictEqual(fitted.root, tmp);
    assert.strictEqual(fitted.rootGuessed, true);
    // the second pass runs with the grown root and finds nothing more to grow for
    assert.deepStrictEqual(fake.calls, [maps, tmp]);
  });

  it('hands back the maps and DITAVAL of the call as absolute paths, since the root they were relative to moved', async () => {
    writeFileSync(join(maps, 'a.ditaval'), '<val/>');
    const fake = crawling([join(topics, 'a.dita')]);
    const fitted = await fitRoot({ maps: ['guide.ditamap'], ditaval: 'a.ditaval' }, undefined, tmp, { resolveScope, ...fake });
    assert.deepStrictEqual(fitted.maps, [join(maps, 'guide.ditamap')]);
    assert.strictEqual(fitted.ditaval, join(maps, 'a.ditaval'));
  });

  it('leaves out of the answer a map or DITAVAL the call did not name', async () => {
    const fitted = await fitRoot({}, undefined, tmp, { resolveScope, ...crawling([join(topics, 'a.dita')]) });
    assert.strictEqual(fitted.maps, undefined);
    assert.strictEqual(fitted.ditaval, undefined);
  });

  it('ignores a file that is not there: there is nothing to grow to', async () => {
    const args: ScopeArgs = {};
    assert.strictEqual(await fitRoot(args, undefined, tmp, { resolveScope, ...crawling([join(topics, 'missing.dita')]) }), args);
  });

  it('does not grow to a disk or the home folder, which are not a project', async () => {
    const args: ScopeArgs = {};
    // a file that is there and shares nothing with the project but the top of the file system
    assert.strictEqual(await fitRoot(args, undefined, tmp, { resolveScope, ...crawling([process.execPath]) }), args);
  });
});
