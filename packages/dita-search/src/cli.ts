#!/usr/bin/env node
// dita-search query <words> [--map <file>]... [options]
// dita-search index --out <file> [--map <file>]...
// dita-search chunks [--out <file>] [--max-chars <n>] [--map <file>]...
//
// `query` reads a DITA project with dita-text (or loads a saved index) and prints the blocks of text that match, best
// first. `index` saves the index of a project to a file, for `query --index`. `chunks` writes the chunk feed
// (`dita-chunks`), for a retrieval system. Warnings go to standard error.
//
// Exit code: 0 done (a query that finds nothing is done), 1 a topic a map reaches could not be read, so the index or
// the chunks lack its text (the hits or the file are still written), 2 the tool failed or was misused.
//
// Writes only the file it is told to write: `index --out`, `chunks --out`.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { resolveScope } from 'dita-text';
import { parseArgs, UsageError, type Args } from './args';
import { buildChunks, buildSearchIndex } from './build';
import { serializeChunks } from './chunks';
import { ConfigError, findConfig, loadConfig } from './config';
import { SearchIndex, type Hit } from './searchIndex';

const EXIT_DONE = 0;
const EXIT_INCOMPLETE = 1;
const EXIT_FAILURE = 2;

const USAGE = `usage: dita-search query <words> [options]
       dita-search index --out <file> [options]
       dita-search chunks [options]

Keyword search over the text of a DITA project as a reader meets it: conrefs and
keys filled in, DITAVAL applied, in English and Chinese. Hits come best first.

query "words"     the blocks that have all the words; "a phrase" in quotes (the shell
                  must pass the quotes on: '"save as"') needs its words next to
                  each other; a * at the end of a word means
                  words that start with it. There is no OR and no NOT.
index             write the index of the project to --out, to query it later
chunks            write the text of the project cut into chunks for a retrieval
                  system (the dita-chunks feed): one JSON object a line, after a
                  format record, to standard output or to --out

where to look (as for dita-text):
  --map <file>      a map to start from, relative to the current folder; may be
                    given more than once; default: the maps of dita-check.json
  --root <dir>      what may be read; default: the root of dita-check.json,
                    else the repository of the first map
  --ditaval <file>  apply a DITAVAL file to every map of the run
  --config <file>   read this config file; default: dita-check.json in the
                    current folder, if there is one

query options:
  --index <file>    query a saved index instead of reading the project
  --lang <code>     only text in this language (en matches en-US); text that
                    names none is taken to be in this one when the project is read
  --in <path>       only files whose path starts with this (a folder, say)
  --kind <kind>     prose or code
  --element <tag>   only this element, as written (p, title, ...); may be repeated
  --limit <n>       at most this many hits; default 20
  --offset <n>      skip this many hits first
  --json            print {"total":n,"hits":[...]} as JSON instead of lines

index options:
  --out <file>      the file to write

chunks options:
  --out <file>      the file to write; default: standard output
  --max-chars <n>   the most characters a chunk holds when it can be split, at
                    the boundary of a block; default 1200. A table, a code
                    block or a paragraph longer than this is one chunk.

  -h, --help        print this text
  -v, --version     print the version

A hit is printed as file:line: snippet, then one line for each place the topic
is published, as titles from the map down to the section: "  Guide > Saving >
Procedure". The line is where the text appears; text a conref brings in is at
the topic that reuses it, with where it is written, and a hit with a key in it
says where the key is defined.

exit code: 0 done (nothing found is done), 1 a topic could not be read (the
index or the chunks lack its text), 2 the tool failed`;

function version(): string {
  const pkg: unknown = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8'));
  return typeof pkg === 'object' && pkg !== null && 'version' in pkg ? String((pkg as { version: unknown }).version) : 'unknown';
}

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/** What to read, from the options and the config file. */
function scopeOf(args: Args, cwd: string): ReturnType<typeof resolveScope> {
  const configFile = args.config !== undefined ? resolve(cwd, args.config) : findConfig(cwd);
  if (args.config !== undefined && configFile !== undefined && !existsSync(configFile)) throw new ConfigError(`${args.config}: no such file`);
  return resolveScope({ root: args.root, maps: args.maps, ditaval: args.ditaval }, configFile === undefined ? undefined : loadConfig(configFile), cwd);
}

/** The index, from a saved file or from the project; and whether it lacks text. */
async function load(args: Args, cwd: string): Promise<{ index: SearchIndex; incomplete: boolean }> {
  if (args.index !== undefined) {
    const file = resolve(cwd, args.index);
    if (!existsSync(file)) throw new Error(`${args.index}: no such file`);
    let data: unknown;
    try {
      data = JSON.parse(readFileSync(file, 'utf8'));
    } catch (err) {
      throw new Error(`${args.index}: not valid JSON (${err instanceof Error ? err.message : String(err)})`);
    }
    try {
      return { index: SearchIndex.fromJSON(data), incomplete: false };
    } catch (err) {
      throw new Error(`${args.index}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  const scope = scopeOf(args, cwd);
  const built = await buildSearchIndex(scope, { lang: args.lang });
  for (const line of built.skipped) console.error(`error: ${line}`);
  for (const line of built.unresolved) console.error(`warning: ${line}`);
  for (const line of built.notes) console.error(`warning: ${line}`);
  if (built.skipped.length > 0) console.error(`warning: the index is incomplete: ${plural(built.skipped.length, 'topic')} not read, so their text is not in it`);
  return { index: built.index, incomplete: built.skipped.length > 0 };
}

const line = (hit: Hit): string => {
  const first = `${hit.file}:${hit.line}: ${hit.snippet}${hit.reuse === null ? '' : `  (written at ${hit.reuse.file}:${hit.reuse.line})`}`;
  const places = hit.breadcrumbs.map(({ path }) => {
    const trail = [...path];
    if (hit.topic !== '' && trail[trail.length - 1] !== hit.topic) trail.push(hit.topic);
    for (const section of hit.section.slice(hit.outerTopics)) if (trail[trail.length - 1] !== section) trail.push(section);
    return trail.length === 0 ? '' : `  ${trail.join(' > ')}`;
  }).filter((text) => text !== '');
  return [first, ...places].join('\n');
};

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

  if (args.command === 'chunks') {
    const built = await buildChunks(scopeOf(args, cwd), { maxChars: args.maxChars });
    for (const line of built.skipped) console.error(`error: ${line}`);
    for (const line of built.unresolved) console.error(`warning: ${line}`);
    for (const line of built.notes) console.error(`warning: ${line}`);
    const incomplete = built.skipped.length > 0;
    if (incomplete) console.error(`warning: the chunks are incomplete: ${plural(built.skipped.length, 'topic')} not read, so their text is not in them`);
    const feed = serializeChunks(built.chunks);
    if (args.out !== undefined) writeFileSync(resolve(cwd, args.out), feed);
    else process.stdout.write(feed);
    console.error(plural(built.chunks.length, 'chunk'));
    return incomplete ? EXIT_INCOMPLETE : EXIT_DONE;
  }

  if (args.command === 'index') {
    const { index, incomplete } = await load(args, cwd);
    writeFileSync(resolve(cwd, args.out as string), `${JSON.stringify(index)}\n`);
    console.error(`${plural(index.size, 'block')} indexed${incomplete ? ' (incomplete)' : ''}`);
    return incomplete ? EXIT_INCOMPLETE : EXIT_DONE;
  }

  const { index, incomplete } = await load(args, cwd);
  const result = index.query(args.query as string, {
    in: args.in,
    kind: args.kind,
    lang: args.lang,
    element: args.elements.length > 0 ? args.elements : undefined,
    limit: args.limit,
    offset: args.offset,
  });
  if (args.json) console.log(JSON.stringify(result));
  else for (const hit of result.hits) console.log(line(hit));
  console.error(`${plural(result.total, 'hit')}${result.hits.length < result.total ? `, ${result.hits.length} shown` : ''}${incomplete ? '; the index is incomplete' : ''}`);
  return incomplete ? EXIT_INCOMPLETE : EXIT_DONE;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    if (err instanceof UsageError) console.error('run dita-search --help for the options');
    process.exitCode = EXIT_FAILURE;
  },
);
