import * as assert from 'node:assert';
import { join } from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
import { renamePreview } from '../src/rename';
import { fixture, projectConfig, projectDir } from './fixtures';

const textOf = (path: string): string => readFileSync(join(projectDir, path), 'utf8');
const locate = (text: string, offset: number): { line: number; column: number } => {
  const before = text.slice(0, offset);
  return { line: before.split('\n').length, column: offset - before.lastIndexOf('\n') };
};

describe('the rename preview tool', () => {
  it('finds the references to the renamed topic, in the map and in the key definition', async () => {
    const result = await renamePreview({ renames: [{ from: 'usage.dita', to: 'using.dita' }] }, projectConfig(), projectDir);
    assert.deepStrictEqual(result.renames, [{ from: 'usage.dita', to: 'using.dita' }]);
    assert.strictEqual(result.filesAffected, 2);
    assert.deepStrictEqual(result.edits.items.map((e) => e.file), ['guide.ditamap', 'keys.ditamap']);
    for (const edit of result.edits.items) {
      assert.strictEqual(edit.oldText, 'usage.dita');
      assert.strictEqual(edit.newText, 'using.dita');
    }
  });

  it('gives offsets and lines that cut the old text out of the file and put the new text in its place', async () => {
    const result = await renamePreview({ renames: [{ from: 'usage.dita', to: 'using.dita' }] }, projectConfig(), projectDir);
    for (const edit of result.edits.items) {
      const text = textOf(edit.file);
      assert.strictEqual(text.slice(edit.start, edit.end), edit.oldText);
      assert.deepStrictEqual({ line: edit.line, column: edit.column }, locate(text, edit.start));
      const rewritten = text.slice(0, edit.start) + edit.newText + text.slice(edit.end);
      assert.ok(rewritten.includes('using.dita') && !rewritten.includes('usage.dita'));
    }
  });

  it('writes nothing: the project is as it was after the preview', async () => {
    const before = textOf('guide.ditamap');
    await renamePreview({ renames: [{ from: 'usage.dita', to: 'using.dita' }] }, projectConfig(), projectDir);
    assert.strictEqual(textOf('guide.ditamap'), before);
    assert.strictEqual(existsSync(join(projectDir, 'using.dita')), false);
    assert.strictEqual(existsSync(join(projectDir, 'usage.dita')), true);
  });

  it('says so when the file it is told about is not there, and still previews the references to it', async () => {
    const result = await renamePreview({ renames: [{ from: 'nope.dita', to: 'other.dita' }] }, projectConfig(), projectDir);
    assert.ok(result.warnings.some((w) => /nope\.dita does not exist/.test(w)));
    assert.strictEqual(result.edits.total, 0);
  });

  it('pages the edits', async () => {
    const result = await renamePreview({ renames: [{ from: 'usage.dita', to: 'using.dita' }], limit: 1 }, projectConfig(), projectDir);
    assert.strictEqual(result.edits.total, 2);
    assert.strictEqual(result.edits.items.length, 1);
    assert.strictEqual(result.edits.hasMore, true);
  });

  it('refuses a rename that leaves the root', async () => {
    const outside = fixture('outside-root', 'secret.dita');
    await assert.rejects(renamePreview({ renames: [{ from: 'usage.dita', to: outside }] }, projectConfig(), projectDir), /outside the root/);
  });
});
