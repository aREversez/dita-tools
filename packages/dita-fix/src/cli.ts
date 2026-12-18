#!/usr/bin/env node
// dita-fix links [--map <file>]... [--accept-case] [--write]
// dita-fix rename <from> <to> [--map <file>]... [--write]
//
// Exit code: 0 done (or nothing to do), 1 `links` left broken references that need a decision, 2 the tool failed.

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs, UsageError } from './args';
import { writePlan } from './apply';
import { ConfigError, findConfig, loadConfig } from './config';
import { fitRoot } from './fitRoot';
import { planLinks } from './links';
import { formatLinks, formatRename, jsonLinks, jsonRename } from './report';
import { planRename } from './rename';
import { resolveScope } from './scope';

const EXIT_DONE = 0;
const EXIT_LEFT = 1;
const EXIT_FAILURE = 2;

const USAGE = `usage: dita-fix links [options]
       dita-fix rename <from> <to> [options]

Repairs a DITA project. Nothing is written unless --write is given: without it
the command shows what it would change.

commands:
  links             point references to a missing file at the file of that name
                    that exists, when there is exactly one; list the rest
  rename <from> <to>
                    rename or move a file or folder and rewrite every
                    reference to it

options:
  --map <file>      a map to start from, relative to the current folder; may be
                    given more than once; default: the maps of dita-check.json
  --root <dir>      what may be read and written; default: the root of
                    dita-check.json, else the repository of the first map,
                    else the folder of the map, grown to hold the files the
                    maps name
  --ditaval <file>  (links) apply a DITAVAL file to every map of the run
  --config <file>   read this config file; default: dita-check.json in the
                    current folder, if there is one
  --write           make the changes
  --accept-case     (links) also repair a name that differs in case only
  --json            print the result as JSON
  -h, --help        print this text
  -v, --version     print the version

exit code: 0 done or nothing to do, 1 links left references that need a decision,
2 the tool failed`;

function version(): string {
  const pkg: unknown = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8'));
  return typeof pkg === 'object' && pkg !== null && 'version' in pkg ? String((pkg as { version: unknown }).version) : 'unknown';
}

async function main(argv: string[]): Promise<number> {
  const args = parseArgs(argv);
  if (args.help) {
    console.log(USAGE);
    return EXIT_DONE;
  }
  if (args.version) {
    console.log(version());
    return EXIT_DONE;
  }

  const cwd = process.cwd();
  const configFile = args.config !== undefined ? resolve(cwd, args.config) : findConfig(cwd);
  if (args.config !== undefined && configFile !== undefined && !existsSync(configFile)) throw new ConfigError(`${args.config}: no such file`);
  const config = configFile === undefined ? undefined : loadConfig(configFile);
  // Outside a repository the root is the map's folder, which is often too narrow; grow it before anything reads.
  const scope = resolveScope(await fitRoot({ root: args.root, maps: args.maps, ditaval: args.ditaval }, config, cwd), config, cwd);

  if (args.command === 'links') {
    const plan = await planLinks(scope, { acceptCase: args.acceptCase });
    if (args.write && plan.files.length > 0) writePlan(scope.root, plan.files);
    console.log(args.json ? jsonLinks(plan, args.write) : formatLinks(plan, args.write).join('\n'));
    return plan.left.length > 0 ? EXIT_LEFT : EXIT_DONE;
  }

  const [from, to] = args.paths;
  const plan = await planRename(scope, from, to, cwd);
  if (args.write) writePlan(scope.root, plan.files, plan.rename);
  console.log(args.json ? jsonRename(plan, args.write) : formatRename(plan, args.write).join('\n'));
  return EXIT_DONE;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    if (err instanceof UsageError) console.error('run dita-fix --help for the options');
    process.exitCode = EXIT_FAILURE;
  },
);
