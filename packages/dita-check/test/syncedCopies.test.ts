import * as assert from 'node:assert';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

// Several small files are copied from package to package and "kept in step by hand" (see the header of root.ts),
// because the tools share no library yet: project loading is meant to be shared (roadmap), and until it is, this
// test is the stopgap. It reads the copies from the sibling packages, as plain files, so it needs no build and fails
// the CI job of the package that drifted instead of leaving the difference to be found in a bug report.
//
// When project loading is shared, delete this file together with the copies.
//
// What it compares is the code: comments, blank lines and line endings are not part of it, and the few places where
// a copy differs on purpose are named below and nowhere else. Anything else that differs is drift.
//
// Not covered: dita-check says that a guessed root kept files out in its own report (format.ts), in words made
// for a report with a list of the files, so it has no copy of rootNote.ts. readBoundary.ts, ditaval.ts, exactCase.ts,
// paths.ts and config.ts are copies too but are trimmed to what each package uses, so they cannot be equal.

const PACKAGES = resolve(__dirname, '..', '..', '..');

interface Copies {
  /** The packages that hold the file as `src/<name>`. */
  packages: string[];
  /** Where a copy may differ on purpose: the text of the part that is the copy's own, and what stands in for it. */
  own?: { pattern: RegExp; what: string };
}

const COPIES: Record<string, Copies> = {
  'root.ts': { packages: ['dita-check', 'dita-fix', 'dita-mcp', 'dita-text'] },
  'fitRoot.ts': { packages: ['dita-fix', 'dita-mcp'] },
  'rootNote.ts': {
    packages: ['dita-fix', 'dita-mcp', 'dita-text'],
    // The last sentence of the warning says what is missing and what to do, in the terms of the tool.
    own: { pattern: /^ *'so [^\n]*',$/m, what: "      '<what is missing and what to do>'," },
  },
};

/** The module a copy takes `Scope` and `resolveScope` from is `./scope` in some packages and `./project` in dita-mcp. */
const SCOPE_MODULE = /from '\.\/(scope|project)'/g;

function code(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((line) => !/^\s*\/\//.test(line))
    .map((line) => line.trimEnd())
    .filter((line) => line !== '')
    .join('\n')
    .replace(SCOPE_MODULE, "from './<scope module>'");
}

const source = (pkg: string, name: string): string => readFileSync(join(PACKAGES, pkg, 'src', name), 'utf8');

function firstDifference(a: string, b: string): string {
  const x = a.split('\n');
  const y = b.split('\n');
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if (x[i] !== y[i]) return `line ${i + 1} of the code: ${JSON.stringify(x[i])} against ${JSON.stringify(y[i])}`;
  }
  return 'none';
}

describe('the files that are copied from package to package', () => {
  for (const [name, copies] of Object.entries(COPIES)) {
    it(`${name} is the same code in ${copies.packages.join(', ')}`, () => {
      const [first, ...rest] = copies.packages;
      const reference = normalised(first, name, copies);
      for (const pkg of rest) {
        const other = normalised(pkg, name, copies);
        assert.strictEqual(
          other,
          reference,
          `packages/${pkg}/src/${name} differs from packages/${first}/src/${name} (${firstDifference(reference, other)}). ` +
            'Make the same change in every copy, or, if the copy is meant to differ, say where in syncedCopies.test.ts.',
        );
      }
    });
  }

  it('has no copy that this test does not know of', () => {
    const found: Record<string, string[]> = {};
    for (const pkg of readdirSync(PACKAGES)) {
      if (!existsSync(join(PACKAGES, pkg, 'src'))) continue;
      for (const name of Object.keys(COPIES)) if (existsSync(join(PACKAGES, pkg, 'src', name))) (found[name] ??= []).push(pkg);
    }
    for (const [name, copies] of Object.entries(COPIES)) {
      assert.deepStrictEqual((found[name] ?? []).sort(), [...copies.packages].sort(), `${name}: a package gained or lost a copy; list it in COPIES`);
    }
  });
});

/** The code of one copy, with the part that is allowed to differ replaced, which must be there exactly once. */
function normalised(pkg: string, name: string, copies: Copies): string {
  let text = code(source(pkg, name));
  if (copies.own !== undefined) {
    const { pattern, what } = copies.own;
    assert.strictEqual(text.split('\n').filter((line) => pattern.test(line)).length, 1, `packages/${pkg}/src/${name}: the part that may differ is not one line any more`);
    text = text.replace(pattern, what);
  }
  return text;
}
