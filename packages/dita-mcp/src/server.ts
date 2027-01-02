// The MCP surface: read-only tools over one DITA project. An answer is JSON text, because findings,
// references, files, keys and edits are structured data an agent reads field by field. A failure is a tool
// error with its message, not a dead server: the next call still works.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { nodePlatform } from '@dita-viewer/core/node';
import { z } from 'zod';
import { existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, resolve } from 'node:path';
import { UsageError } from './args';
import { confine, readCeiling } from './ceiling';
import { checkProject, type FindingCategory } from './check';
import { discoverConfig, type Config, type ConfigDiscovery } from './config';
import { projectDiagnostics } from './diagnostics';
import { samePath, spellingOnDisk } from 'dita-project';
import { keyLookup, listKeys } from './keys';
import { linksApply, linksPreview } from './links';
import { mapOutline } from './mapOutline';
import { DEFAULT_LIMIT, MAX_LIMIT } from './paging';
import { refsOf } from './refsOf';
import { renameApply as applyRename, renamePreview } from './rename';
import { search, SearchIndexes } from './search';
import { findUnreferenced } from './unreferenced';
import { fitRoot } from './fitRoot';
import { whereUsed } from './whereUsed';
import type { ScopeArgs } from './project';
import { foldersOfRoots, NO_ROOTS_CAPABILITY, placeInBases, rootsFailed } from './workspace';

export const TOOL_NAMES = ['check', 'project_diagnostics', 'where_used', 'refs_of', 'unreferenced', 'map_outline', 'key_lookup', 'list_keys', 'rename_preview', 'links_preview', 'search'] as const;

export interface ServerOptions {
  /** Where the server was started; a path in a call that is not absolute is read from here. */
  cwd: string;
  config?: Config;
  /** Absolute paths from the command line, used when a call names none. */
  defaults: { root?: string; maps: string[] };
  version: string;
  /** Enables the explicitly requested, confirmation-based rename_apply tool. */
  allowWrite?: boolean;
}

const rootArg = z
  .string()
  .min(1)
  .optional()
  .describe(
    'Usually leave out: the root follows from --root or dita-check.json, else from the first map - the nearest folder above it holding .git, or outside a repository the folder holding the map and the files it names. A call may narrow a limit set by --root or dita-check.json, never widen it. When given: absolute, or relative to a workspace folder of the client, else to the folder the server was started in.',
  );
const mapsArg = z
  .array(z.string().min(1))
  .min(1)
  .optional()
  .describe(
    'The maps to start from. Prefer ABSOLUTE paths: without a root, a relative map is looked up in the workspace folders of the client, then in the folder the server was started in - often neither holds the project, so an absolute path is the safe first call. With a root: relative to it. Default: the maps of dita-check.json, else of --map. Without either, find the top-level .ditamap or .bookmap of the target project and name it here. Maps named together are checked as one publication, so ask about unrelated ones (a translation and its source) one at a time.',
  );
const mapArg = z
  .string()
  .min(1)
  .optional()
  .describe(
    'The map whose key space to read. Prefer an ABSOLUTE path: without a root, a relative map is looked up in the workspace folders of the client, then in the folder the server was started in. With a root: relative to it. Default: the one map the server was started with (--map); started with several, name one here. Without that, the only map of dita-check.json, if it lists one. Without both, find the top-level .ditamap or .bookmap of the target project and name it here.',
  );
const ditavalArg = z.string().min(1).optional().describe('A DITAVAL applied to every map of this call, relative to the root.');
const offsetArg = z.number().int().min(0).optional().describe('How many items of the list to skip; default 0.');
const limitArg = z.number().int().min(1).max(MAX_LIMIT).optional().describe(`How many items of the list to return, at most ${MAX_LIMIT}; default ${DEFAULT_LIMIT}.`);

/** The root and maps a call asks about: what the call names, else what the server was started with; the config fills the rest. */
function scopeFromArgs(args: { root?: string; maps?: string[]; ditaval?: string }, options: ServerOptions): ScopeArgs {
  const maps = args.maps !== undefined && args.maps.length > 0 ? args.maps : options.defaults.maps.length > 0 ? options.defaults.maps : undefined;
  return { root: args.root ?? options.defaults.root, maps, ditaval: args.ditaval };
}

/** A folder that can be scanned as a project: it is there, and it is not a whole disk or a home folder. */
function isProjectFolder(folder: string): boolean {
  if (dirname(folder) === folder || samePath(folder, homedir(), nodePlatform.path.caseSensitive)) return false;
  return existsSync(folder) && statSync(folder).isDirectory();
}

async function call(work: () => Promise<unknown>) {
  try {
    return { content: [{ type: 'text' as const, text: JSON.stringify(await work(), null, 2) }] };
  } catch (err) {
    return { isError: true, content: [{ type: 'text' as const, text: err instanceof Error ? err.message : String(err) }] };
  }
}

export function createServer(options: ServerOptions): McpServer {
  const server = new McpServer({ name: 'dita-mcp', version: options.version });
  const readOnly = { readOnlyHint: true, openWorldHint: false };

  // A call may narrow what is read but not widen it past what the server was started with (see ceiling.ts).
  const ceiling = readCeiling(options);
  // Reading may go without a limit; writing may not, since the agent writes the call that says where.
  if (options.allowWrite && ceiling === undefined) {
    throw new UsageError('--allow-write needs a limit on what may be written: start dita-mcp with --root <dir>, or set "root" in dita-check.json');
  }
  /** What `search` has indexed. It lives as long as the server: the one tool that does not read the project again on every call. */
  const indexes = new SearchIndexes();

  /** The workspace folders the client has told the server about; `why` says so when it has not, or could not. */
  const workspaceFolders = async (): Promise<{ folders: string[]; why?: string }> => {
    if (server.server.getClientCapabilities()?.roots === undefined) return { folders: [], why: NO_ROOTS_CAPABILITY };
    try {
      return { folders: foldersOfRoots((await server.server.listRoots()).roots.map((r) => r.uri)) };
    } catch (err) {
      return { folders: [], why: rootsFailed(err) }; // the cwd is still looked in; the error says why the workspace was not
    }
  };

  /**
   * A relative root or map, made absolute. Where a map is relative to the root, nothing is needed; a map with no
   * root to be relative to is looked for in the client's workspace folders, then in the folder the server runs in,
   * instead of in the latter alone.
   */
  const placed = async (scope: ScopeArgs): Promise<ScopeArgs> => {
    const relativeRoot = scope.root !== undefined && !isAbsolute(scope.root);
    const relativeMaps = scope.root === undefined && options.config?.root === undefined && (scope.maps ?? []).some((m) => !isAbsolute(m));
    if (!relativeRoot && !relativeMaps) return scope;
    const workspace = await workspaceFolders();
    const bases = [...workspace.folders, options.cwd];
    return {
      ...scope,
      root: scope.root === undefined ? undefined : placeInBases(scope.root, bases, 'root', workspace.why),
      maps: relativeMaps ? scope.maps!.map((m) => placeInBases(m, bases, 'map', workspace.why)) : scope.maps,
    };
  };

  /**
   * The config a call is read with: the server's own, else the one of the project the call names, read again on
   * every call. It never moves the ceiling, which is what the person who started the server decided.
   */
  const configFor = ({ root, maps }: ScopeArgs): ConfigDiscovery => {
    if (options.config !== undefined) return { config: options.config };
    const named = root === undefined ? undefined : resolve(options.cwd, root);
    const first = maps?.[0] === undefined ? undefined : resolve(named ?? options.cwd, maps[0]);
    return discoverConfig(named, first, ceiling);
  };

  /**
   * Fits the scope and reads the config of the call. A call that names no root may have its root widened by fitRoot
   * (maps/ beside topics/ outside a repository); the config may sit at that wider root, so it is looked for again
   * there. A config with a root of its own decides the root; otherwise the call keeps the root fitting widened to,
   * which is the folder the config was found in and holds the DITAVAL files the config names.
   */
  const fittedWithConfig = async (asked: ScopeArgs): Promise<{ fitted: ScopeArgs; config: Config | undefined }> => {
    let lookup = configFor(asked);
    let config = lookup.config;
    let args = lookup.candidates === undefined ? asked : { ...asked, configCandidates: lookup.candidates };
    const fit = (found: Config | undefined): Promise<ScopeArgs> => fitRoot(args, found, options.cwd);
    let fitted = await fit(config);
    if (config === undefined && asked.root === undefined && fitted.root !== undefined) {
      lookup = configFor({ root: fitted.root, maps: fitted.maps ?? asked.maps });
      config = lookup.config;
      if (lookup.candidates !== undefined) args = { ...args, configCandidates: lookup.candidates };
      if (config?.root !== undefined) fitted = await fitRoot(args, config, options.cwd);
    }
    return { fitted, config };
  };

  /** The scope of a call, and the config that fills in what the call leaves out. */
  const scopeOf = async (args: { root?: string; maps?: string[]; ditaval?: string }): Promise<{ scope: ScopeArgs; config: Config | undefined }> => {
    const asked = await placed(scopeFromArgs(args, options));
    const { fitted, config } = await fittedWithConfig(asked);
    return { scope: confine(fitted, config, options.cwd, ceiling), config };
  };

  /** The root and map of a question about keys, which is about one map: a key space belongs to a single map. */
  const keyScope = async (args: { map?: string; root?: string; ditaval?: string }) => {
    // The same map named twice is still one map, in two spellings too on a file system that ignores case;
    // several different ones leave the key space ambiguous.
    const caseSensitive = nodePlatform.path.caseSensitive;
    const groups: string[][] = [];
    for (const map of options.defaults.maps) {
      const same = groups.find((group) => samePath(group[0], map, caseSensitive));
      if (same === undefined) groups.push([map]);
      else same.push(map);
    }
    // Keep the spelling the folder uses for a group of two spellings, so the exact-case crawl accepts it whichever
    // spelling was given first. A map given only in the wrong case is still left for the crawl to refuse.
    const started = groups.map((group) => (group.length > 1 && !caseSensitive ? spellingOnDisk(group[0]) : group[0]));
    if (args.map === undefined && started.length > 1) {
      throw new Error(`the server was started with ${started.length} maps: name the one whose keys to read with "map"`);
    }
    const map = args.map ?? started[0];
    const asked = await placed({
      root: args.root ?? options.defaults.root,
      maps: map === undefined ? undefined : [map],
      ditaval: args.ditaval,
    });
    const { fitted, config } = await fittedWithConfig(asked);
    const confined = confine(fitted, config, options.cwd, ceiling);
    return { scope: { root: confined.root, map: confined.maps?.[0], ditaval: confined.ditaval, rootGuessed: confined.rootGuessed }, config };
  };

  server.registerTool(
    'check',
    {
      title: 'Check a DITA project',
      description:
        'Run the completeness checks of @dita-viewer/core on the project\'s maps and everything they reach: broken references, undefined keys, duplicate ids and keys, unreferenced links and the rest. Returns findings with file, line, severity, category and message, filtered and paged. Terminology is not checked, even with "terms" in dita-check.json: terminology findings are dita-check\'s alone. Read-only.',
      inputSchema: {
        root: rootArg,
        maps: mapsArg,
        ditaval: ditavalArg,
        severity: z
          .enum(['error', 'warning', 'info'])
          .optional()
          .describe('Keep findings at least this severe: "error" for errors only, "warning" for warnings and errors. Default: everything.'),
        category: z.string().min(1).optional().describe('Keep one category, as the findings spell it (for example "missing-reference").'),
        filePrefix: z.string().min(1).optional().describe('Keep findings under a file or folder, relative to the root (for example "docs/admin").'),
        offset: offsetArg,
        limit: limitArg,
      },
      annotations: readOnly,
    },
    (args) =>
      call(async () => {
        const { scope, config } = await scopeOf(args);
        return checkProject(
          { ...scope, severity: args.severity, category: args.category as FindingCategory | undefined, filePrefix: args.filePrefix, offset: args.offset, limit: args.limit },
          config,
          options.cwd,
        );
      }),
  );

  server.registerTool(
    'project_diagnostics',
    {
      title: 'Overview of a DITA project',
      description:
        'One concise overview of an unfamiliar project: resolved root and configuration, configured and discovered maps, a "filters" section listing the .ditaval files found under the root (count, up to 20 relative paths, and whether the walk was complete; no map-to-filter pairing is guessed), bounded inventory and unreferenced counts, findings summarized by severity and category with at most five examples chosen one per category (worst severity first, then the most frequent, ties by category name), refused/unreadable files, partial-analysis indicators, and which MCP tool to call next. Works without a configured map; configured map/DITAVAL pairs are reported as configured. Terminology is not checked and is reported as not checked; full findings and file lists are left to check and unreferenced. Read-only.',
      inputSchema: { root: rootArg, maps: mapsArg, ditaval: ditavalArg },
      annotations: readOnly,
    },
    (args) =>
      call(async () => {
        let requested = await placed(scopeFromArgs(args, options));
        // With no root or map from anywhere, the client's workspace is a better place to look than the folder the
        // server happens to run in. One folder is used; among several there is no telling which is meant.
        const unnamed = requested.root === undefined && requested.maps === undefined && options.config?.root === undefined && !options.config?.maps?.length;
        const folders = unnamed ? (await workspaceFolders()).folders.filter(isProjectFolder) : [];
        if (folders.length === 1) requested = { ...requested, root: folders[0] };
        const { fitted, config } = await fittedWithConfig(requested);
        return projectDiagnostics(fitted, config, options.cwd, {
          ...(ceiling === undefined ? {} : { ceiling }),
          ...(folders.length > 1 ? { workspaceFolders: folders } : {}),
        });
      }),
  );

  server.registerTool(
    'where_used',
    {
      title: 'Find what references a file',
      description:
        'Find the topicrefs, maprefs, keyrefs, conrefs and links of the crawled maps that point at one file, with the file and line of each, and say whether a root map reaches the file at all. Use it before changing, moving or deleting a file. Read-only.',
      inputSchema: { file: z.string().min(1).describe('The file to ask about, relative to the root.'), root: rootArg, maps: mapsArg, ditaval: ditavalArg, offset: offsetArg, limit: limitArg },
      annotations: readOnly,
    },
    (args) =>
      call(async () => {
        const { scope, config } = await scopeOf(args);
        return whereUsed({ ...scope, file: args.file, offset: args.offset, limit: args.limit }, config, options.cwd);
      }),
  );

  server.registerTool(
    'refs_of',
    {
      title: 'Show what a file points at',
      description:
        'The references one file makes -- topicrefs, maprefs, keyrefs, conrefs, images, links -- with the line of each, where it lands and how it was written (href, keyref, conref, conkeyref). The other direction of where_used: what this file depends on. Read-only.',
      inputSchema: { file: z.string().min(1).describe('The file to ask about, relative to the root.'), root: rootArg, maps: mapsArg, ditaval: ditavalArg, offset: offsetArg, limit: limitArg },
      annotations: readOnly,
    },
    (args) =>
      call(async () => {
        const { scope, config } = await scopeOf(args);
        return refsOf({ ...scope, file: args.file, offset: args.offset, limit: args.limit }, config, options.cwd);
      }),
  );

  server.registerTool(
    'unreferenced',
    {
      title: 'List files no map refers to',
      description:
        'List the files under the given folders that no map, and no topic those maps reach, refers to, after the include and exclude filters. Files that a CSS url(), an Oxygen .opt resource or an HTML href/src under the root names are listed apart in referencedOutsideDita, with the files that name them, because the publication build may still need them; only unreferenced is safe to delete. Answers what can be deleted and what the build forgets to include. Read-only.',
      inputSchema: {
        root: rootArg,
        maps: mapsArg,
        folders: z.array(z.string().min(1)).min(1).optional().describe('The folders to look in, relative to the root. Default: the whole root.'),
        include: z.string().optional().describe('File name patterns to keep, comma-separated, with * and ?. Default: every file.'),
        exclude: z.string().optional().describe('File name patterns to leave out, comma-separated. Default: .DS_Store, .gitignore, .hgignore, *.ditaval, *.xpr.'),
        excludeFolders: z.string().optional().describe('Folder name patterns not to descend into, comma-separated. Default: CVS, .svn, _svn, .git, .hg, temp, out.'),
        offset: offsetArg,
        limit: limitArg,
      },
      annotations: readOnly,
    },
    (args) =>
      call(async () => {
        const { scope, config } = await scopeOf(args);
        return findUnreferenced({
          ...scope,
          folders: args.folders,
          include: args.include,
          exclude: args.exclude,
          excludeFolders: args.excludeFolders,
          offset: args.offset,
          limit: args.limit,
        }, config, options.cwd);
      }),
  );

  server.registerTool(
    'key_lookup',
    {
      title: 'Look a key up in a map',
      description:
        'Look one key up in the key space of one map: where it is defined (file, line, key scope, href, target, the keyref it redirects to and the text it shows, each when it has one), and where it is used, with the uses that match no definition. A key means nothing outside a map, so the map is part of the question. Read-only.',
      inputSchema: {
        key: z.string().min(1).describe('The key, as written in a keyref, a conkeyref or a map; a scoped key may be written "scope.name".'),
        map: mapArg,
        root: rootArg,
        ditaval: ditavalArg,
        offset: offsetArg,
        limit: limitArg,
      },
      annotations: readOnly,
    },
    (args) =>
      call(async () => {
        const { scope, config } = await keyScope(args);
        return keyLookup({ key: args.key, offset: args.offset, limit: args.limit, ...scope }, config, options.cwd);
      }),
  );

  server.registerTool(
    'map_outline',
    {
      title: 'Show what a map contains',
      description:
        'The navigation elements of the project\'s maps in crawl order -- topicrefs, maprefs, keydefs and the rest -- each with the map file, line, href, the keys it defines, the key it points at, and whether it carries its own navigation title. The place to start when the project is unfamiliar. Read-only.',
      inputSchema: { root: rootArg, maps: mapsArg, ditaval: ditavalArg, offset: offsetArg, limit: limitArg },
      annotations: readOnly,
    },
    (args) =>
      call(async () => {
        const { scope, config } = await scopeOf(args);
        return mapOutline({ ...scope, offset: args.offset, limit: args.limit }, config, options.cwd);
      }),
  );

  server.registerTool(
    'list_keys',
    {
      title: 'List the keys of a map',
      description:
        'List the definitions of one map\'s key space, sorted by key and scope, with the qualified names, the scope each lives in and, when it has one, its target, the keyref it redirects to and the text it shows. The discovery step before key_lookup, which needs the exact name. Read-only.',
      inputSchema: {
        map: mapArg,
        root: rootArg,
        ditaval: ditavalArg,
        prefix: z.string().min(1).optional().describe('Keep only keys, or qualified names, that start with this.'),
        offset: offsetArg,
        limit: limitArg,
      },
      annotations: readOnly,
    },
    (args) =>
      call(async () => {
        const { scope, config } = await keyScope(args);
        return listKeys({ prefix: args.prefix, offset: args.offset, limit: args.limit, ...scope }, config, options.cwd);
      }),
  );

  server.registerTool(
    'rename_preview',
    {
      title: 'Preview a rename',
      description:
        'Preview what renaming or moving files would change: the edits to hrefs, keyrefs, conrefs and similar values that point at them, computed by @dita-viewer/core with its own resolution rules. Returns file, line, column and the old and new text of each edit. Nothing is written: apply the edits yourself. Read-only.',
      inputSchema: {
        renames: z
          .array(z.object({ from: z.string().min(1), to: z.string().min(1) }))
          .min(1)
          .describe('The files and where they go, both relative to the root. Name a folder in both paths to move the folder.'),
        root: rootArg,
        maps: mapsArg,
        ditaval: ditavalArg,
        offset: offsetArg,
        limit: limitArg,
      },
      annotations: readOnly,
    },
    (args) =>
      call(async () => {
        const { scope, config } = await scopeOf(args);
        return renamePreview({ ...scope, renames: args.renames, offset: args.offset, limit: args.limit }, config, options.cwd);
      }),
  );

  server.registerTool(
    'links_preview',
    {
      title: 'Preview the repair of broken links',
      description:
        'Preview how references to files that are not there could be repaired: each is pointed at the file of that name that exists, when there is exactly one (or one that differs in case only, with acceptCase). What exists in several places, or nowhere, is listed with its candidates and never guessed at. A reference into a git submodule declared in .gitmodules is listed with kind submodule and never repaired by name. Returns the repairs, what is left for a person, and the edits with file, line and column. Nothing is written. offset and limit page each list. Read-only.',
      inputSchema: {
        acceptCase: z.boolean().optional().describe('Also repair a reference whose file differs from it in the case of its name only.'),
        root: rootArg,
        maps: mapsArg,
        ditaval: ditavalArg,
        offset: offsetArg,
        limit: limitArg,
      },
      annotations: readOnly,
    },
    (args) =>
      call(async () => {
        const { scope, config } = await scopeOf(args);
        return linksPreview({ ...scope, acceptCase: args.acceptCase, offset: args.offset, limit: args.limit }, config, options.cwd);
      }),
  );

  server.registerTool(
    'search',
    {
      title: 'Search the text of the project',
      description:
        'Keyword search over the text a reader of the published topics meets: conrefs and keys filled in, the DITAVAL applied, English and Chinese words, code blocks included at a lower rank. Words must all be in the block; "quoted words" must be next to each other; a word ending in * is a prefix. No OR and no NOT. Each hit is one block of text with file, line, element, kind, topic title, section titles, a snippet with the offsets of the words that matched, the maps that publish it, breadcrumbs (each publication path from a map title down to the topic, one for every place a map reaches it, so a topic in several maps or places has several), and, for text a conref brought in or a key supplied, where it is written or defined (reuse). The index is built on the first call and built again when a file of the project has changed; builtAt says when. Read-only.',
      inputSchema: {
        query: z.string().min(1).describe('The words to look for, as one string. Quote a phrase: "save as". A trailing * makes a prefix.'),
        in: z.string().min(1).optional().describe('Only files whose path starts with this, relative to the root (a folder, say: "topics/admin/").'),
        kind: z.enum(['prose', 'code']).optional().describe('Only prose, or only code blocks. Default: both.'),
        lang: z.string().min(1).optional().describe('Only text in this language: "en" matches "en-US". Text that names no language is taken to be in it.'),
        root: rootArg,
        maps: mapsArg,
        ditaval: ditavalArg,
        offset: offsetArg,
        limit: limitArg,
      },
      annotations: readOnly,
    },
    (args) =>
      call(async () => {
        const { scope, config } = await scopeOf(args);
        return search({ ...scope, query: args.query, in: args.in, kind: args.kind, lang: args.lang, offset: args.offset, limit: args.limit }, config, options.cwd, indexes);
      }),
  );

  if (options.allowWrite) {
    server.registerTool(
      'rename_apply',
      {
        title: 'Apply a confirmed file or folder rename',
        description:
          'Rebuild the rename plan of one file or folder on the server and compare its SHA-256 digest with the digest returned by rename_preview. If any source text, anything in a renamed folder, the rename target or a computed edit changed, refuse without writing. A folder holding a symbolic link, or a target that exists, is not confirmed. Requires starting the server with --allow-write.',
        inputSchema: {
          from: z.string().min(1).describe('The existing file or folder, relative to the project root.'),
          to: z.string().min(1).describe('The new path, relative to the project root; it must not exist yet.'),
          planDigest: z.string().regex(/^[a-f0-9]{64}$/).describe('The planDigest returned by rename_preview for this exact rename.'),
          root: rootArg,
          maps: mapsArg,
          ditaval: ditavalArg,
        },
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
      },
      (args) =>
        call(async () => {
          const { scope, config } = await scopeOf(args);
          return applyRename({ ...scope, from: args.from, to: args.to, planDigest: args.planDigest }, config, options.cwd);
        }),
    );

    server.registerTool(
      'links_apply',
      {
        title: 'Apply a confirmed repair of broken links',
        description:
          'Plan the repair of broken links again on the server and compare the SHA-256 digest of the complete plan, and of the text of every file it changes, with the digest returned by links_preview. If any file or any edit differs, refuse without writing. Use the same acceptCase as the preview. Requires starting the server with --allow-write.',
        inputSchema: {
          planDigest: z.string().regex(/^[a-f0-9]{64}$/).describe('The planDigest returned by links_preview.'),
          acceptCase: z.boolean().optional().describe('As it was in the preview.'),
          root: rootArg,
          maps: mapsArg,
          ditaval: ditavalArg,
        },
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
      },
      (args) =>
        call(async () => {
          const { scope, config } = await scopeOf(args);
          return linksApply({ ...scope, acceptCase: args.acceptCase, planDigest: args.planDigest }, config, options.cwd);
        }),
    );
  }

  return server;
}
