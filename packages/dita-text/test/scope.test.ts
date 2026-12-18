import * as assert from 'node:assert';
import { join } from 'node:path';
import { parseConfig } from '../src/config';
import { resolveScope } from '../src/scope';
import { map, project, topic } from './helpers';

// A map named on the command line is the one the config lists when both name the same file. Whether two spellings
// name the same file depends on the file system, so the tests pass that in: `false` is what Windows and macOS give,
// and it can be tested on any host because the config is only parsed, and its paths need not exist.
describe('a map named on the command line that the config lists too', () => {
  const setup = (): { dir: string; config: ReturnType<typeof parseConfig> } => {
    const dir = project({ 'guide.ditamap': map('a.dita'), 'a.dita': topic('a'), 'admin.ditaval': '<val/>' });
    const config = parseConfig(JSON.stringify({ maps: [{ map: 'GUIDE.ditamap', ditaval: 'admin.ditaval' }] }), join(dir, 'dita-check.json'));
    return { dir, config };
  };

  it('keeps the DITAVAL of the config when the spelling differs in case on a file system that ignores case', () => {
    const { dir, config } = setup();
    const scope = resolveScope({ root: dir, maps: [join(dir, 'guide.ditamap')] }, config, dir, false);
    assert.deepStrictEqual(scope.entries, [{ map: join(dir, 'guide.ditamap'), ditaval: join(dir, 'admin.ditaval') }]);
  });

  it('treats the two spellings as two maps on a file system that tells them apart', () => {
    const { dir, config } = setup();
    const scope = resolveScope({ root: dir, maps: [join(dir, 'guide.ditamap')] }, config, dir, true);
    assert.deepStrictEqual(scope.entries, [{ map: join(dir, 'guide.ditamap') }]);
  });

  it('keeps the DITAVAL of the config when the spelling is the same, on either kind of file system', () => {
    const dir = project({ 'guide.ditamap': map('a.dita'), 'a.dita': topic('a'), 'admin.ditaval': '<val/>' });
    const config = parseConfig(JSON.stringify({ maps: [{ map: 'guide.ditamap', ditaval: 'admin.ditaval' }] }), join(dir, 'dita-check.json'));
    for (const caseSensitive of [true, false]) {
      const scope = resolveScope({ root: dir, maps: [join(dir, 'guide.ditamap')] }, config, dir, caseSensitive);
      assert.strictEqual(scope.entries[0].ditaval, join(dir, 'admin.ditaval'), `caseSensitive: ${caseSensitive}`);
    }
  });

  it('matches a spelling with another slash or a dot segment, whatever the case rule', () => {
    const { dir, config } = setup();
    const scope = resolveScope({ root: dir, maps: ['./sub/../guide.ditamap'] }, config, dir, false);
    assert.strictEqual(scope.entries[0].ditaval, join(dir, 'admin.ditaval'));
  });
});
