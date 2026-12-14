import * as assert from 'node:assert';
import { join } from 'node:path';
import type { Config } from '../src/config';
import { resolveScope } from '../src/project';
import { projectDir } from './fixtures';

const guide = join(projectDir, 'guide.ditamap');
const keys = join(projectDir, 'keys.ditamap');
const admin = join(projectDir, 'admin.ditaval');

const config = (): Config => ({ file: join(projectDir, 'dita-check.json'), root: projectDir, maps: [{ map: guide, ditaval: admin }, { map: keys }] });

describe('the scope of a call', () => {
  it('takes the maps of the config with the DITAVAL each has there', () => {
    assert.deepStrictEqual(resolveScope({}, config(), projectDir).entries, [{ map: guide, ditaval: admin }, { map: keys }]);
  });

  it('keeps the DITAVAL of the config for a map that the call names and the config lists', () => {
    assert.deepStrictEqual(resolveScope({ maps: ['guide.ditamap'] }, config(), projectDir).entries, [{ map: guide, ditaval: admin }]);
    assert.deepStrictEqual(resolveScope({ maps: ['keys.ditamap', 'guide.ditamap'] }, config(), projectDir).entries, [{ map: keys }, { map: guide, ditaval: admin }]);
  });

  it('gives a map that the config does not list no DITAVAL', () => {
    assert.deepStrictEqual(resolveScope({ maps: ['intro.dita'] }, config(), projectDir).entries, [{ map: join(projectDir, 'intro.dita') }]);
    assert.deepStrictEqual(resolveScope({ maps: ['guide.ditamap'] }, undefined, projectDir).entries, [{ map: guide }]);
  });

  it('lets a DITAVAL of the call replace the one of the config', () => {
    // Only the path is resolved here, not what the file holds, so any file in the root stands for "another DITAVAL".
    assert.deepStrictEqual(resolveScope({ maps: ['guide.ditamap'], ditaval: 'intro.dita' }, config(), projectDir).entries, [
      { map: guide, ditaval: join(projectDir, 'intro.dita') },
    ]);
  });
});
