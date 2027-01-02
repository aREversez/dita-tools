#!/usr/bin/env node
// dita-check [<map>...] [--config <file>] [--root <dir>] [--ditaval <file>] [--fail-on error|warning] [--baseline <file> [--update-baseline]] [--format text|json|github|gitlab [--output <file>]]
//
// Exit code: 0 nothing at or above the failing severity, 1 issues found, 2 the tool failed (see exitCodes.ts).

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs, UsageError } from './args';
import { applyBaseline, BaselineError, createBaseline, loadBaseline, serializeBaseline } from './baseline';
import { checkMaps } from './check';
import { findConfig, loadConfig } from './config';
import { EXIT_FAILURE, exitCodeFor } from './exitCodes';
import { formatJson, formatText } from './format';
import { formatGithub, formatGitlab } from './report';
import { plan } from './plan';
import { repairLines } from './repair';
import { loadTerms } from './termsFile';

const USAGE = `usage: dita-check [<map>...] [options]

Checks DITA maps and every map and topic they reach for broken references,
undefined keys, duplicate IDs and the other completeness checks of
@dita-viewer/core. With no map on the command line, the maps are the ones
listed in dita-check.json.

options:
  --config <file>          read this config file; default: dita-check.json in the current folder, if there is one
  --baseline <file>        fail only on findings that are not in this baseline file
  --update-baseline        write the findings of this run to the baseline file, and exit 0
  --root <dir>             what may be read; default: the repository the maps are in
  --ditaval <file>         apply a DITAVAL file to the one map given (must be inside the root)
  --fail-on error|warning  lowest severity that fails the build; default: error
  --format <format>        text (default), json, github (annotations) or gitlab (Code Quality)
  --output <file>          write the json or gitlab report to this file, and print the text report
  --json                   same as --format json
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
  const configFile = args.config !== undefined ? resolve(args.config) : findConfig(process.cwd());
  const run = plan(args, configFile === undefined ? undefined : loadConfig(configFile));
  const baselineFile = run.baseline === undefined ? undefined : resolve(run.baseline);
  // Read before the check, so that a missing or wrong baseline fails at once and not after a long run.
  const baseline = baselineFile !== undefined && !run.updateBaseline ? readBaseline(baselineFile) : undefined;
  const termRules = run.terms === undefined ? undefined : run.terms.flatMap((file) => loadTerms(file));

  const result = await checkMaps(run.entries, { root: run.root, checks: run.checks, orphans: run.orphans, terms: termRules, titles: args.format === 'json', profiling: run.profiling });

  if (run.updateBaseline && baselineFile !== undefined) {
    const written = createBaseline(result.findings);
    writeFileSync(baselineFile, serializeBaseline(written));
    console.log(`wrote the baseline to ${run.baseline}: ${plural(result.findings.length, 'finding', 'findings')} in ${plural(written.findings.length, 'entry', 'entries')}`);
    return 0;
  }

  const applied = baseline === undefined ? undefined : applyBaseline(result.findings, baseline);
  const reported = applied === undefined ? result : { ...result, findings: applied.fresh };
  const summary = applied === undefined ? undefined : { known: applied.known, stale: applied.stale };
  // GitHub and GitLab read paths relative to the folder of the project, which their runners say in a variable.
  const github = { base: process.env.GITHUB_WORKSPACE ?? process.cwd() };
  const gitlab = { base: process.env.CI_PROJECT_DIR ?? process.cwd() };
  const repair = repairLines(reported, args);
  const machine = args.format === 'json' ? formatJson(reported, summary) : args.format === 'gitlab' ? formatGitlab(reported, gitlab) : undefined;
  if (args.output !== undefined && machine !== undefined) {
    // The file is written whether or not the build passes: an empty report is what clears issues that were fixed.
    writeFileSync(resolve(args.output), `${machine}\n`);
    for (const line of formatText(reported, summary, repair)) console.log(line);
  } else if (machine !== undefined) console.log(machine);
  else if (args.format === 'github') for (const line of formatGithub(reported, github, summary)) console.log(line);
  else for (const line of formatText(reported, summary, repair)) console.log(line);
  return exitCodeFor(reported.findings, run.failOn);
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** A baseline that is not there is an error, not an empty baseline: it would fail every old issue as new. */
function readBaseline(file: string): ReturnType<typeof loadBaseline> {
  if (!existsSync(file)) throw new BaselineError(`${file}: no such file; --update-baseline creates it from the findings of a run`);
  return loadBaseline(file);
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
