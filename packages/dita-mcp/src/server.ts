// The MCP surface: five read-only tools over one DITA project. An answer is JSON text, because findings,
// references, files, keys and edits are structured data an agent reads field by field. A failure is a tool
// error with its message, not a dead server: the next call still works.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { checkProject } from './check';
import type { Config } from './config';
import { keyLookup } from './keys';
import { DEFAULT_LIMIT, MAX_LIMIT } from './paging';
import { renamePreview } from './rename';
import { findUnreferenced } from './unreferenced';
import { whereUsed } from './whereUsed';
import type { ScopeArgs } from './project';

export const TOOL_NAMES = ['check', 'where_used', 'unreferenced', 'key_lookup', 'rename_preview'] as const;

export interface ServerOptions {
  /** Where the server was started; a path in a call that is not absolute is read from here. */
  cwd: string;
  config?: Config;
  /** Absolute paths from the command line, used when a call names none. */
  defaults: { root?: string; maps: string[] };
  version: string;
}

const rootArg = z
  .string()
  .min(1)
  .optional()
  .describe('What may be read: an absolute path, or relative to the folder the server was started in. Default: the root of dita-check.json, else the repository of the first map.');
const mapsArg = z
  .array(z.string().min(1))
  .min(1)
  .optional()
  .describe('The maps to start from, relative to the root. Default: the maps of dita-check.json, else the maps given with --map.');
const ditavalArg = z.string().min(1).optional().describe('A DITAVAL applied to every map of this call, relative to the root.');
const offsetArg = z.number().int().min(0).optional().describe('How many items of the list to skip; default 0.');
const limitArg = z.number().int().min(1).max(MAX_LIMIT).optional().describe(`How many items of the list to return, at most ${MAX_LIMIT}; default ${DEFAULT_LIMIT}.`);

/** The root and maps a call asks about: what the call names, else what the server was started with; the config fills the rest. */
function scopeOf(args: { root?: string; maps?: string[]; ditaval?: string }, options: ServerOptions): ScopeArgs {
  const maps = args.maps !== undefined && args.maps.length > 0 ? args.maps : options.defaults.maps.length > 0 ? options.defaults.maps : undefined;
  return { root: args.root ?? options.defaults.root, maps, ditaval: args.ditaval };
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

  server.registerTool(
    'check',
    {
      title: 'Check a DITA project',
      description:
        'Run the completeness checks of @dita-viewer/core on the project\'s maps and everything they reach: broken references, undefined keys, duplicate ids and keys, unreferenced links and the rest. Returns findings with file, line, severity, category and message, one page at a time. Read-only.',
      inputSchema: { root: rootArg, maps: mapsArg, ditaval: ditavalArg, offset: offsetArg, limit: limitArg },
      annotations: readOnly,
    },
    (args) => call(() => checkProject({ ...scopeOf(args, options), offset: args.offset, limit: args.limit }, options.config, options.cwd)),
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
    (args) => call(() => whereUsed({ ...scopeOf(args, options), file: args.file, offset: args.offset, limit: args.limit }, options.config, options.cwd)),
  );

  server.registerTool(
    'unreferenced',
    {
      title: 'List files no map refers to',
      description:
        'List the files under the given folders that no map, and no topic those maps reach, refers to, after the include and exclude filters. Answers what can be deleted and what the build forgets to include. Read-only.',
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
      call(() =>
        findUnreferenced(
          {
            ...scopeOf(args, options),
            folders: args.folders,
            include: args.include,
            exclude: args.exclude,
            excludeFolders: args.excludeFolders,
            offset: args.offset,
            limit: args.limit,
          },
          options.config,
          options.cwd,
        ),
      ),
  );

  server.registerTool(
    'key_lookup',
    {
      title: 'Look a key up in a map',
      description:
        'Look one key up in the key space of one map: where it is defined (file, line, key scope, href and target), and where it is used, with the uses that match no definition. A key means nothing outside a map, so the map is part of the question. Read-only.',
      inputSchema: {
        key: z.string().min(1).describe('The key, as written in a keyref, a conkeyref or a map; a scoped key may be written "scope.name".'),
        map: z.string().min(1).optional().describe('The map whose key space to read, relative to the root. Default: the only map of dita-check.json, if it lists one.'),
        root: rootArg,
        ditaval: ditavalArg,
        offset: offsetArg,
        limit: limitArg,
      },
      annotations: readOnly,
    },
    (args) => call(() => keyLookup({ ...args, root: args.root ?? options.defaults.root, ditaval: args.ditaval }, options.config, options.cwd)),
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
    (args) => call(() => renamePreview({ ...scopeOf(args, options), renames: args.renames, offset: args.offset, limit: args.limit }, options.config, options.cwd)),
  );

  return server;
}
