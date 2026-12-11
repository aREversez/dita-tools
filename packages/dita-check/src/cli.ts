#!/usr/bin/env node
// dita-check <map> [--root <dir>] [--ditaval <file>] [--fail-on error|warning] [--json]
//
// Exit code: 0 nothing at or above the failing severity, 1 issues found, 2 the tool failed (see exitCodes.ts).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs, UsageError } from './args';
import { check } from './check';
import { EXIT_FAILURE, exitCodeFor } from './exitCodes';
import { formatJson, formatText } from './format';

const USAGE = `usage: dita-check <map> [options]

Checks a DITA map and every map and topic it reaches for broken references,
undefined keys, duplicate IDs and the other completeness checks of
@dita-viewer/core.

options:
  --root <dir>             what may be read; default: the repository the map is in
  --ditaval <file>         apply a DITAVAL file (must be inside the root)
  --fail-on error|warning  lowest severity that fails the build; default: error
  --json                   print the findings as JSON
  -h, --help               print this text
  -v, --version            print the version

exit code: 0 clean, 1 issues found, 2 the tool failed`;

function version(): string {
  const pkg: unknown = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8'));
  return typeof pkg === 'object' && pkg !== null && 'version' in pkg ? String((pkg as { version: unknown }).version) : 'unknown';
}

async function main(argv: string[]): Promise<number> {
  const args = parseArgs(argv);
  if (args.help) {
    console.log(USAGE);
    return 0;
  }
  if (args.version) {
    console.log(version());
    return 0;
  }
  const result = await check(args.map as string, { root: args.root, ditaval: args.ditaval });
  if (args.json) console.log(formatJson(result));
  else for (const line of formatText(result)) console.log(line);
  return exitCodeFor(result.findings, args.failOn);
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    if (err instanceof UsageError) console.error('run dita-check --help for the options');
    process.exitCode = EXIT_FAILURE;
  },
);
