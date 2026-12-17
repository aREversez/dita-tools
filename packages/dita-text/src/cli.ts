#!/usr/bin/env node
// dita-text [--map <file>]... [--out <file>] [--lang <code>]
//
// Prints the text of a DITA project as JSON Lines, one record per block of text. Warnings go to standard error.
//
// Exit code: 0 no topic failed, 1 a topic a map reaches could not be read or parsed (`feed.skipped`), so the feed is
// incomplete, 2 the tool failed.
//
// Files that a guessed root kept the crawl from are not a failure: they are a warning (`rootNote`) and the exit code
// stays 0, because the feed on standard output is still usable. A root that was named on purpose (--root, or `root`
// in dita-check.json) is a decision and is not warned about.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs, UsageError } from './args';
import { ConfigError, findConfig, loadConfig } from './config';
import { buildFeed, formatFeedFile } from './feed';
import { resolveScope } from './scope';

const EXIT_DONE = 0;
const EXIT_INCOMPLETE = 1;
const EXIT_FAILURE = 2;

const USAGE = `usage: dita-text [options]

Prints the text of a DITA project as JSON Lines: one record per paragraph, list
item, title, table cell and so on, with the inline markup flattened into it.
Content that a conref brings in is left where it is written, and keys are filled
in. Code blocks and comments are left out.

The first line is not a block but the format record, {"format":"dita-text","version":1}.
Each record after it has: file (relative to the root), line, element, id (when the element
has one), lang (or null), text, and keys (the keys that supplied part of the
text, when there are any).

options:
  --map <file>      a map to start from, relative to the current folder; may be
                    given more than once; default: the maps of dita-check.json
  --root <dir>      what may be read; default: the root of dita-check.json,
                    else the repository of the first map
  --ditaval <file>  apply a DITAVAL file to every map of the run
  --config <file>   read this config file; default: dita-check.json in the
                    current folder, if there is one
  --lang <code>     the language of text that neither its topic nor its map
                    gives one (xml:lang); default: null
  --out <file>      write the feed to this file instead of standard output
  -h, --help        print this text
  -v, --version     print the version

exit code: 0 no topic failed (a warning says when a guessed root left files out),
1 a topic could not be read (the feed is incomplete), 2 the tool failed`;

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
  const scope = resolveScope(
    { root: args.root, maps: args.maps, ditaval: args.ditaval },
    configFile === undefined ? undefined : loadConfig(configFile),
    cwd,
  );

  const feed = await buildFeed(scope, { lang: args.lang });
  const text = formatFeedFile(feed.records);
  if (args.out === undefined) process.stdout.write(text);
  else writeFileSync(resolve(cwd, args.out), text);

  for (const line of feed.skipped) console.error(`error: ${line}`);
  for (const line of feed.unresolved) console.error(`warning: ${line}`);
  for (const line of feed.notes) console.error(`warning: ${line}`);
  console.error(
    `${feed.records.length} text block${feed.records.length === 1 ? '' : 's'} from ${feed.topics} topic${feed.topics === 1 ? '' : 's'}` +
      (feed.unresolved.length > 0 ? `; ${feed.unresolved.length} reference${feed.unresolved.length === 1 ? '' : 's'} filled in nothing` : '') +
      (feed.skipped.length > 0 ? `; ${feed.skipped.length} not read` : ''),
  );
  return feed.skipped.length > 0 ? EXIT_INCOMPLETE : EXIT_DONE;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    if (err instanceof UsageError) console.error('run dita-text --help for the options');
    process.exitCode = EXIT_FAILURE;
  },
);
