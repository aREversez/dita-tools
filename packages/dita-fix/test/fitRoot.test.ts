import * as assert from 'node:assert';
import { join } from 'node:path';
import { fitRoot } from '../src/fitRoot';
import { planLinks } from '../src/links';
import { resolveScope } from '../src/scope';
import { map, project, topic } from './helpers';

describe('the root of a project that is not in a repository', () => {
  it('grows from the folder of the map to hold the topics beside it, and a repair outside the map\'s folder is found', async () => {
    const dir = project({
      'maps/guide.ditamap': map('../topics/keep.dita', '../topics/real.dita'),
      'topics/keep.dita': topic('keep'),
      'moved/real.dita': topic('real'),
    });
    const args = await fitRoot({ maps: ['maps/guide.ditamap'] }, undefined, dir);
    assert.strictEqual(args.root, dir);
    const scope = resolveScope(args, undefined, dir);
    const plan = await planLinks(scope);
    assert.deepStrictEqual(plan.fixes.map((f) => [f.to, f.kind]), [['moved/real.dita', 'unique']]);
    assert.deepStrictEqual(plan.warnings, []);
  });

  it('still counts as guessed after it grew, so what it still leaves out is reported', async () => {
    const dir = project({
      'maps/guide.ditamap': map('../topics/keep.dita', '../elsewhere/gone.dita'),
      'topics/keep.dita': topic('keep'),
      'elsewhere/other.dita': topic('other'),
    });
    const args = await fitRoot({ maps: ['maps/guide.ditamap'] }, undefined, dir);
    const scope = resolveScope(args, undefined, dir);
    assert.strictEqual(scope.rootGuessed, true);
  });

  it('leaves the call as it is when nothing that exists lies outside, and the plan then says what it could not see', async () => {
    const dir = project({ 'maps/guide.ditamap': map('../topics/real.dita'), 'moved/real.dita': topic('real') });
    const given = { maps: ['maps/guide.ditamap'] };
    assert.strictEqual(await fitRoot(given, undefined, dir), given);
    const plan = await planLinks(resolveScope(given, undefined, dir));
    assert.strictEqual(plan.warnings.length, 1);
  });

  it('leaves a root that the call names', async () => {
    const dir = project({ 'maps/guide.ditamap': map('../topics/a.dita'), 'topics/a.dita': topic('a') });
    const args = { root: join(dir, 'maps'), maps: ['guide.ditamap'] };
    assert.strictEqual(await fitRoot(args, undefined, dir), args);
  });

  it('leaves the root of a repository', async () => {
    const dir = project({ 'maps/guide.ditamap': map('../topics/a.dita'), 'topics/a.dita': topic('a'), '.git/HEAD': 'ref: refs/heads/main\n' });
    const args = { maps: ['maps/guide.ditamap'] };
    assert.strictEqual(await fitRoot(args, undefined, dir), args);
  });
});
