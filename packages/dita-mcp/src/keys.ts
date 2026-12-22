// What a key means in one map: where it is defined, in which key scope, at which target, and where it is
// used. The map is part of the question because a key has no meaning outside one: the same name can mean two
// files in two publications. `listKeys` is the same key space from the other side: what keys does this map have.

import { buildKeyMapFromMap, setReadRoots, type KeyDef } from '@dita-viewer/core';
import type { Config } from './config';
import { crawlProject, type ProjectCrawl } from './crawl';
import { exclusive } from './exclusive';
import { byCode } from './order';
import { pageOf, type Page } from './paging';
import { reportPath } from 'dita-project';
import { resolveScope, type Scope } from './project';
import { rootNote } from './rootNote';

export interface KeyDefinition {
  key: string;
  /** The names the definition answers to, with the prefixes of its key scopes. */
  qualified: string[];
  /** The key scope chains it lives in ('' is the root scope). */
  scopes: string[];
  /** The href as written, if the definition has one. */
  href?: string;
  /** What the href resolves to, relative to the root. */
  target?: string;
  /** The key this definition redirects to (`<keydef keyref="...">`); such a definition has no target of its own. */
  keyref?: string;
  /**
   * The text a keyref to this key shows, from the definition's `<topicmeta>` (keyword, else link text, navigation
   * title or short description). Only on the definition that is in effect, and absent when it has no such text.
   */
  text?: string;
  /** Where the definition is, relative to the root. */
  file: string;
  /** 1-based. */
  line: number;
  format?: string;
  /** True for a subject a subject scheme defines: the key names a classification value, not a file. */
  subject?: boolean;
}

export interface KeyUseSite {
  /** Relative to the root. */
  file: string;
  /** 1-based. */
  line: number;
  /** The attribute value as written (a keyref may carry a `/elementid`). */
  value?: string;
  attribute?: 'keyref' | 'conkeyref';
  tag?: string;
}

export interface KeyLookupArgs {
  /** The key name, as written in a `keyref`, a `conkeyref` or a map (a scoped key may be written `scope.name`). */
  key: string;
  /** The map whose key space is read; relative to the root. Default: the only map of the config, if it has one. */
  map?: string;
  /** What may be read; relative to the working folder. Default: the config's root, or the repository of the map. */
  root?: string;
  /** A DITAVAL to apply; relative to the root. Default: the config's, for the map it names. */
  ditaval?: string;
  /** Set when the root was widened from a guess (see `fitRoot`); not an argument of the tool. */
  rootGuessed?: boolean;
  offset?: number;
  limit?: number;
}

export interface KeyLookupResult {
  /** Absolute. */
  root: string;
  /** The map whose key space was read, relative to the root. */
  map: string;
  key: string;
  defined: boolean;
  definitions: KeyDefinition[];
  /** Every place the key is written, whether or not it resolves. */
  uses: Page<KeyUseSite>;
  /** Uses that matched no definition (core's undefined-key finding). */
  undefinedUses: number;
  /**
   * Why this answer may be incomplete: a root guessed from the map kept the crawl from files the project names.
   * Absent when there is nothing to say.
   */
  warnings?: string[];
}

export interface ListKeysArgs {
  /** The map whose key space is read; relative to the root. Default: the only map of the config, if it has one. */
  map?: string;
  /** What may be read; relative to the working folder. Default: the config's root, or the repository of the map. */
  root?: string;
  /** A DITAVAL to apply; relative to the root. */
  ditaval?: string;
  /** Set when the root was widened from a guess (see `fitRoot`); not an argument of the tool. */
  rootGuessed?: boolean;
  /** Keep only keys, or qualified names, that start with this. */
  prefix?: string;
  offset?: number;
  limit?: number;
}

export interface ListKeysResult {
  /** Absolute. */
  root: string;
  /** The map whose key space was read, relative to the root. */
  map: string;
  /** The prefix the list was filtered by, when there was one. */
  prefix?: string;
  /** Every definition in the key space, sorted by key and scope; a key defined twice appears twice. */
  keys: Page<KeyDefinition>;
  /**
   * Why this answer may be incomplete: a root guessed from the map kept the crawl from files the project names.
   * Absent when there is nothing to say.
   */
  warnings?: string[];
}

/**
 * The map whose keys a call reads. A key space belongs to one map, so a call that names none needs a config
 * with exactly one map; anything else is a question without an answer, not a question to guess at.
 */
function keySpace(args: { map?: string; root?: string; ditaval?: string; rootGuessed?: boolean }, config: Config | undefined, cwd: string): Scope {
  const only = config?.maps?.length === 1 ? config.maps[0] : undefined;
  if (args.map === undefined && only === undefined) {
    throw new Error(config?.maps?.length ? 'the config lists several maps: name the one whose keys to read with "map", or start the server with one --map' : 'no map: find the .ditamap and .bookmap files of the project and name the top-level one in "map" by its absolute path, or start the server with one --map');
  }
  return resolveScope(
    {
      root: args.root,
      maps: [args.map ?? only!.map],
      // The config's DITAVAL for the map comes with the map (see resolveScope); only a call's own replaces it.
      ditaval: args.ditaval,
      rootGuessed: args.rootGuessed,
    },
    config,
    cwd,
  );
}

/**
 * The text of each definition that is in effect. Core's crawl records where a key points but not what it says,
 * so the maps are read again with `buildKeyMapFromMap`, which gives the value the preview shows: one per name,
 * the first definition winning. A definition gets that value only when it is the first to answer to its most
 * qualified name, so a shadowed one is never given the winner's text. Core gives the key name itself for a key
 * without text, so a text equal to the name is left out too.
 */
async function keyTexts(project: ProjectCrawl): Promise<{ texts: Map<KeyDef, string>; warnings: string[] }> {
  const texts = new Map<KeyDef, string>();
  let values: Map<string, string>;
  try {
    // The read roots of core are process-wide, as in crawlProject.
    values = await exclusive(async () => {
      setReadRoots([project.root]);
      try {
        return buildKeyMapFromMap(project.maps[0], { filter: project.filter });
      } finally {
        setReadRoots(undefined);
      }
    });
  } catch (err) {
    return { texts, warnings: [`the text of the keys could not be read, so no definition has "text": ${err instanceof Error ? err.message : String(err)}`] };
  }
  const claimed = new Set<string>();
  for (const d of project.crawl.keyDefs) {
    const name = d.qualified.reduce((a, b) => (b.length > a.length ? b : a), d.key);
    const value = values.get(name);
    if (!claimed.has(name) && value !== undefined && value !== d.key) texts.set(d, value);
    for (const q of d.qualified) claimed.add(q);
  }
  return { texts, warnings: [] };
}

function definitionOf(root: string, d: KeyDef, text: string | undefined): KeyDefinition {
  const definition: KeyDefinition = {
    key: d.key,
    qualified: [...d.qualified],
    scopes: [...d.scopeIds],
    file: reportPath(root, d.file),
    line: d.line,
  };
  if (d.href !== undefined) definition.href = d.href;
  if (d.target !== undefined) definition.target = reportPath(root, d.target);
  if (d.keyref !== undefined) definition.keyref = d.keyref;
  if (text !== undefined) definition.text = text;
  if (d.format !== undefined) definition.format = d.format;
  if (d.subject === true) definition.subject = true;
  return definition;
}

export async function keyLookup(args: KeyLookupArgs, config: Config | undefined, cwd: string): Promise<KeyLookupResult> {
  const scope = keySpace(args, config, cwd);
  const project = await crawlProject(scope);
  const { crawl, refused } = project;
  const { texts, warnings: textWarnings } = await keyTexts(project);

  const definitions = crawl.keyDefs
    .filter((d) => d.key === args.key || d.qualified.includes(args.key))
    .map((d) => definitionOf(scope.root, d, texts.get(d)));

  const uses = crawl.keyUses
    .filter((u) => u.key === args.key)
    .map(
      (u): KeyUseSite => ({
        file: reportPath(scope.root, u.file),
        line: u.line,
        ...(u.value === undefined ? {} : { value: u.value }),
        ...(u.attribute === undefined ? {} : { attribute: u.attribute }),
        ...(u.tag === undefined ? {} : { tag: u.tag }),
      }),
    )
    .sort((a, b) => byCode(a.file, b.file) || a.line - b.line || byCode(a.value ?? '', b.value ?? ''));

  // A definition under a key scope answers to the bare name only inside that scope, so asking for the bare name
  // lists it as a near miss -- `scopes` says where it lives -- without calling the key defined. A qualified name
  // (`p.name`) is defined when a definition answers to it.
  const qualified = args.key.includes('.');
  const defined = definitions.some((d) => (qualified ? d.qualified.includes(args.key) : d.scopes.includes('')));

  const result: KeyLookupResult = {
    root: scope.root,
    map: reportPath(scope.root, scope.entries[0].map),
    key: args.key,
    defined,
    definitions,
    uses: pageOf(uses, args.offset, args.limit),
    undefinedUses: crawl.undefinedKeys.filter((u) => u.key === args.key).length,
  };
  const warnings = [...rootNote(scope, refused), ...textWarnings];
  if (warnings.length > 0) result.warnings = warnings;
  return result;
}

export async function listKeys(args: ListKeysArgs, config: Config | undefined, cwd: string): Promise<ListKeysResult> {
  const scope = keySpace(args, config, cwd);
  const project = await crawlProject(scope);
  const { crawl, refused } = project;
  const { texts, warnings: textWarnings } = await keyTexts(project);

  const prefix = args.prefix;
  const keys = crawl.keyDefs
    .filter((d) => prefix === undefined || d.key.startsWith(prefix) || d.qualified.some((q) => q.startsWith(prefix)))
    .map((d) => definitionOf(scope.root, d, texts.get(d)))
    .sort((a, b) => byCode(a.key, b.key) || byCode(a.scopes.join(' '), b.scopes.join(' ')) || byCode(a.file, b.file) || a.line - b.line);

  const result: ListKeysResult = {
    root: scope.root,
    map: reportPath(scope.root, scope.entries[0].map),
    keys: pageOf(keys, args.offset, args.limit),
  };
  if (prefix !== undefined) result.prefix = prefix;
  const warnings = [...rootNote(scope, refused), ...textWarnings];
  if (warnings.length > 0) result.warnings = warnings;
  return result;
}
