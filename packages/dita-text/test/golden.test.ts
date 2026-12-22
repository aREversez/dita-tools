import * as assert from 'node:assert';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildFeed, formatFeedFile } from '../src/feed';
import { resolveScope } from '../src/scope';
import { FIXTURE } from './fixture';
import { project } from './helpers';

// The feed is frozen (see the README): its bytes for a project must not change because something else was added
// to the package. These files were written by the code as it was before the search mode, and a change to them is
// a change of what a feed means. To rewrite one on purpose: `UPDATE_GOLDEN=1 npm test`, and say why in the commit.
const GOLDEN = join(__dirname, '..', '..', 'test', 'golden');

function golden(name: string, actual: string): void {
  const path = join(GOLDEN, name);
  if (process.env.UPDATE_GOLDEN === '1') writeFileSync(path, actual);
  // A checkout that converts line endings (git on Windows) turns the file's "\n" into "\r\n"; the feed's are "\n".
  // `.gitattributes` asks for "\n", and this makes the test hold if a checkout ignores it.
  assert.strictEqual(actual, readFileSync(path, 'utf8').replace(/\r\n/g, '\n'), `${name}: the feed changed`);
}

describe('the feed of the fixture project', () => {
  it('is, byte for byte, what it was, for a map and its DITAVAL', async () => {
    const dir = project(FIXTURE);
    const scope = resolveScope({ root: dir, maps: [join(dir, 'guide.ditamap')], ditaval: join(dir, 'admin.ditaval') }, undefined, dir);
    const feed = await buildFeed(scope);
    golden('feed-guide.jsonl', formatFeedFile(feed.records));
    assert.deepStrictEqual([feed.topics, feed.skipped, feed.unresolved, feed.notes], [3, [], [], []]);
  });

  it('is, byte for byte, what it was, for two maps that publish a topic under different keys', async () => {
    const dir = project(FIXTURE);
    const scope = resolveScope({ root: dir, maps: [join(dir, 'guide.ditamap'), join(dir, 'other.ditamap')] }, undefined, dir);
    const feed = await buildFeed(scope);
    golden('feed-two-maps.jsonl', formatFeedFile(feed.records));
    assert.deepStrictEqual([feed.topics, feed.skipped, feed.unresolved, feed.notes], [4, [], [], []]);
  });
});
