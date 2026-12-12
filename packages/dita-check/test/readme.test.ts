import * as assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CHECK_FLAGS } from '../src/check';

// The README lists the names a config file may use under "checks". A name that is added to or removed from core's
// list must change the README too, or it documents a file that is refused (or leaves a switch unmentioned).
describe('the README', () => {
  const text = readFileSync(resolve(__dirname, '..', '..', 'README.md'), 'utf8');

  it('names every check that the config file can switch', () => {
    const missing = CHECK_FLAGS.filter((flag) => !text.includes(`\`${flag}\``));
    assert.deepStrictEqual(missing, []);
  });

  it('does not name a check that the config file refuses', () => {
    const paragraph = text.slice(text.indexOf('are the ones `@dita-viewer/core` uses:'), text.indexOf('`includeRemote` only counts'));
    const named = [...paragraph.matchAll(/`([A-Za-z]+)`/g)].map((m) => m[1]);
    assert.deepStrictEqual(
      named.filter((n) => !(CHECK_FLAGS as readonly string[]).includes(n)),
      [],
    );
    assert.ok(named.length === CHECK_FLAGS.length);
  });

  // The workflow that publishes runs for tags named dita-check-<version>, and a tag is what `uses:` takes as a ref.
  it('names the action by a tag that the release workflow creates the pattern of', () => {
    const refs = [...text.matchAll(/uses: aREversez\/dita-tools\/packages\/dita-check@(\S+)/g)].map((m) => m[1]);
    assert.ok(refs.length > 0, 'the README shows no use of the action');
    for (const ref of refs) assert.match(ref, /^dita-check-\d+\.\d+\.\d+$/);
  });
});
