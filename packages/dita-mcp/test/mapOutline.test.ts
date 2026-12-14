import * as assert from 'node:assert';
import { mapOutline } from '../src/mapOutline';
import { projectConfig, projectDir } from './fixtures';

describe('the map outline tool', () => {
  it('lists the navigation elements of the map and of the maps it references', async () => {
    const result = await mapOutline({}, projectConfig(), projectDir);
    assert.deepStrictEqual(result.maps, ['guide.ditamap']);
    assert.deepStrictEqual(result.entries.items.map((e) => [e.file, e.line, e.tag, e.href]), [
      ['guide.ditamap', 4, 'topicref', 'keys.ditamap'],
      ['keys.ditamap', 4, 'keydef', 'usage.dita'],
      ['guide.ditamap', 5, 'topicref', 'intro.dita'],
      ['guide.ditamap', 6, 'topicref', 'install.dita'],
      ['guide.ditamap', 7, 'topicref', 'usage.dita'],
    ]);
  });

  it('says whether an element carries its own navigation title', async () => {
    const result = await mapOutline({}, projectConfig(), projectDir);
    for (const entry of result.entries.items) assert.strictEqual(entry.navTitle, false);
  });

  it('pages the outline, so a big map is read a page at a time', async () => {
    const result = await mapOutline({ offset: 1, limit: 2 }, projectConfig(), projectDir);
    assert.strictEqual(result.entries.total, 5);
    assert.deepStrictEqual(result.entries.items.map((e) => e.line), [4, 5]);
    assert.strictEqual(result.entries.hasMore, true);
    assert.strictEqual(result.entries.nextOffset, 3);
  });
});
