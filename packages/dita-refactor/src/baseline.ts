// The findings dita-check's baseline lists under a path that a rename moves.
//
// A baseline names each finding by its file, so after a rename the old entries match nothing and the same findings
// count as new: a build that passed fails after a change that broke nothing. Like dita-check.json, the baseline is a
// file a project keeps, and it is not rewritten here; the plan says what it lists.

import { readFileSync } from 'node:fs';
import { reportPath } from 'dita-project';
import type { Rename } from './edits';

/** `findings` of the baseline, or none: a file that is missing or wrong is dita-check's to report, not a rename's. */
function entriesOf(file: string): unknown[] {
  try {
    const data = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) as { findings?: unknown } | null;
    return Array.isArray(data?.findings) ? data.findings : [];
  } catch {
    return [];
  }
}

/** One warning for each rename whose old path, or a file below it, has findings in the baseline. */
export function baselineWarnings(root: string, baseline: string, renames: readonly Rename[]): string[] {
  const entries = entriesOf(baseline) as Array<{ file?: unknown; count?: unknown } | null>;
  return renames.flatMap(({ oldPath, newPath }) => {
    if (oldPath === newPath) return [];
    const from = reportPath(root, oldPath);
    let findings = 0;
    for (const entry of entries) {
      const file = entry?.file;
      if (typeof file !== 'string' || (file !== from && !file.startsWith(`${from}/`))) continue;
      findings += typeof entry?.count === 'number' ? entry.count : 1;
    }
    if (findings === 0) return [];
    const [what, them, those] = findings === 1 ? ['1 finding', 'it', 'that entry names'] : [`${findings} findings`, 'them', 'those entries name'];
    return [`${reportPath(root, baseline)} lists ${what} under ${from}; it is not changed, so dita-check will report ${them} as new until ${those} the new path`];
  });
}
