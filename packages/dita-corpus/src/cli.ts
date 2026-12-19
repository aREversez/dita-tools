#!/usr/bin/env node
// dita-corpus --src-map <file> --src-root <dir> --src-lang <code> --tgt-map <file> --tgt-root <dir> --tgt-lang <code> [options]
//
// Reads the two language versions of a project with dita-text, pairs their blocks of text, and prints the pairs as
// JSON Lines. What it could not pair goes to a CSV report (--report). Warnings go to standard error.
//
// Exit code: 0 done (some text may be unpaired: that is a report, not a failure), 1 a topic of either side could not
// be read, so the corpus is incomplete, 2 the tool failed or was misused, 3 text is unpaired and --fail-on-unmatched
// was given. 1 wins over 3.
//
// Writes only the files it is told to write: --out and --report.

import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { resolveScope } from 'dita-text';
import { parseArgs, UsageError } from './args';
import { buildCorpus, type SideReport } from './corpus';
import { formatPairsFeed, formatReport } from './format';

const EXIT_DONE = 0;
const EXIT_INCOMPLETE = 1;
const EXIT_FAILURE = 2;
const EXIT_UNMATCHED = 3;

const USAGE = `usage: dita-corpus --src-map <file> --src-root <dir> --src-lang <code>
                   --tgt-map <file> --tgt-root <dir> --tgt-lang <code> [options]

Pairs the text of two language versions of a DITA project, for a bilingual
corpus. Each side is read as dita-text reads it (conrefs and keys filled in,
DITAVAL applied), then the blocks are paired: files by their path relative to
the side's root, blocks inside a file by id where both sides have the same one,
and by position only where both sides have the same elements in the same order
between two ids. Anything else is not paired, and is listed with the reason.

Prints the pairs as JSON Lines. The first line is the format record,
{"format":"dita-pairs","version":1,"src":"<lang>","tgt":"<lang>"}. Each line after
it is a pair: src and tgt (file, line, element, id when there is one, text, keys
when there are any), by ("id" or "position") and flags.

options, for each side (--src-... and --tgt-...):
  --src-map <file>      a map to start from, relative to the current folder; may
                        be given more than once; needed
  --src-root <dir>      what may be read, and what the side's paths are relative
                        to; needed, since the two sides are paired by those paths
  --src-lang <code>     the language of the side, such as en-US; needed
  --src-ditaval <file>  apply a DITAVAL file to this side's maps

other options:
  --out <file>          write the pairs to this file instead of standard output
  --report <file>       write what was not paired to this file, as CSV
  --fail-on-unmatched   exit with 3 when anything is not paired
  -h, --help            print this text
  -v, --version         print the version

exit code: 0 done, 1 a topic could not be read (the corpus is incomplete),
2 the tool failed, 3 text is not paired and --fail-on-unmatched was given`;

function version(): string {
  const pkg: unknown = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8'));
  return typeof pkg === 'object' && pkg !== null && 'version' in pkg ? String((pkg as { version: unknown }).version) : 'unknown';
}

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

function say(name: string, report: SideReport): void {
  for (const line of report.skipped) console.error(`error: ${name}: ${line}`);
  for (const line of report.unresolved) console.error(`warning: ${name}: ${line}`);
  for (const line of report.notes) console.error(`warning: ${name}: ${line}`);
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
  const src = resolveScope({ root: args.srcRoot, maps: args.srcMaps, ditaval: args.srcDitaval }, undefined, cwd);
  const tgt = resolveScope({ root: args.tgtRoot, maps: args.tgtMaps, ditaval: args.tgtDitaval }, undefined, cwd);
  const corpus = await buildCorpus({ scope: src, lang: args.srcLang }, { scope: tgt, lang: args.tgtLang });

  const feed = formatPairsFeed(corpus.pairs, { src: args.srcLang, tgt: args.tgtLang });
  if (args.out === undefined) process.stdout.write(feed);
  else writeFileSync(resolve(cwd, args.out), feed);
  if (args.report !== undefined) writeFileSync(resolve(cwd, args.report), formatReport(corpus.unmatched));

  say('source', corpus.sides.src);
  say('target', corpus.sides.tgt);
  if (corpus.sides.src.records > 0 && corpus.sides.tgt.records > 0 && corpus.files.both.length === 0) {
    console.error('warning: no file is on both sides; are --src-root and --tgt-root the folders whose paths match?');
  }

  const ambiguous = new Set(corpus.unmatched.filter((u) => u.code === 'ambiguous-file').map((u) => u.block.file)).size;
  if (ambiguous > 0) console.error(`warning: ${plural(ambiguous, 'file')} not paired because a text was read in two key spaces${args.report === undefined ? '; --report says which' : '; the report says which'}`);

  const byId = corpus.pairs.filter((p) => p.by === 'id').length;
  const srcLeft = corpus.unmatched.filter((u) => u.side === 'src').length;
  const flagged = corpus.pairs.filter((p) => p.flags.length > 0).length;
  console.error(
    `${plural(corpus.pairs.length, 'pair')} (${byId} by id, ${corpus.pairs.length - byId} by position); ` +
      `${plural(corpus.unmatched.length, 'block')} not paired (${srcLeft} source, ${corpus.unmatched.length - srcLeft} target) ` +
      `in ${plural(new Set(corpus.unmatched.map((u) => u.block.file)).size, 'file')}` +
      (flagged > 0 ? `; ${flagged} flagged for review` : ''),
  );

  if (corpus.sides.src.skipped.length + corpus.sides.tgt.skipped.length > 0) return EXIT_INCOMPLETE;
  return args.failOnUnmatched && corpus.unmatched.length > 0 ? EXIT_UNMATCHED : EXIT_DONE;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    if (err instanceof UsageError) console.error('run dita-corpus --help for the options');
    process.exitCode = EXIT_FAILURE;
  },
);
