import * as assert from 'node:assert';
import { join } from 'node:path';
import { rootNote } from '../src/rootNote';

const root = join('/project', 'maps');
const guessed = { root, rootGuessed: true };
const REST = 'so a thing is missing. Say what to do';

describe('the note about a guessed root', () => {
  it('says nothing when the root was named or has a repository', () => {
    assert.deepStrictEqual(rootNote({ root, rootGuessed: false }, [join('/project', 'topics', 'a.dita')], REST), []);
  });

  it('says nothing when no file was kept out', () => {
    assert.deepStrictEqual(rootNote(guessed, [], REST), []);
  });

  it('says what was guessed, names the file kept out relative to the root, and ends with the tool\'s own clause', () => {
    const [note, ...rest] = rootNote(guessed, [join('/project', 'topics', 'a.dita')], REST);
    assert.strictEqual(rest.length, 0);
    assert.match(note, /^no repository was found above the map and no root was named, so the root is /);
    assert.ok(note.includes(root), note);
    assert.match(note, /1 file the project names lie outside it and was not read \(\.\.\/topics\/a\.dita\), so a thing is missing\. Say what to do$/);
  });

  it('counts the files and names three of them, then says how many more', () => {
    const refused = ['a', 'b', 'c', 'd', 'e'].map((n) => join('/project', 'topics', `${n}.dita`));
    const [note] = rootNote(guessed, refused, REST);
    assert.match(note, /5 files the project names lie outside it and were not read/);
    assert.match(note, /\(\.\.\/topics\/a\.dita, \.\.\/topics\/b\.dita, \.\.\/topics\/c\.dita, and 2 more\)/);
    assert.ok(!note.includes('d.dita'), note);
  });

  it('does not say "and 0 more" for exactly three', () => {
    const refused = ['a', 'b', 'c'].map((n) => join('/project', 'topics', `${n}.dita`));
    assert.ok(!rootNote(guessed, refused, REST)[0].includes('more'));
  });
});
