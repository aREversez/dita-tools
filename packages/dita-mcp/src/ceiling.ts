// What the server may read, as the person who started it decided, and not as a tool call asks.
//
// A tool call can name its own `root`. Without a limit above it, an agent -- or a document that talks an agent into
// it -- could widen its own read root to `/`, and `--root` would be a default and not a boundary. The ceiling is
// the folder the server was told to read: a call may narrow the root to a folder inside it, never leave it.
// Whoever wants the server to read more says so when starting it (`--root`), where an agent cannot reach.

import { resolve } from 'node:path';
import { isPathInside } from '@dita-viewer/core';
import type { Config } from './config';
import { resolveScope, type ScopeArgs } from './project';

export interface CeilingSource {
  /** Where the server was started. */
  cwd: string;
  config?: Config;
  /** Absolute paths from the command line. */
  defaults: { root?: string; maps: string[] };
}

/**
 * The folder no call may leave: `--root`, else the root of dita-check.json. Without either there is none: a call may
 * then name a map anywhere, which is what a person who works outside a project folder asks for. That holds for
 * reading only: a server started with --allow-write does not start without one of the two.
 */
export function readCeiling(source: CeilingSource): string | undefined {
  if (source.defaults.root !== undefined) return resolve(source.cwd, source.defaults.root);
  return source.config?.root;
}

/**
 * Throws when the root a call would read is outside `ceiling`; returns the arguments otherwise. The root is worked
 * out as the tool will work it out, from the same arguments. A call that cannot be resolved at all passes: the tool
 * reports that failure itself, with its own message, and reads nothing.
 */
export function confine(args: ScopeArgs, config: Config | undefined, cwd: string, ceiling: string | undefined): ScopeArgs {
  if (ceiling === undefined) return args;
  let root: string;
  try {
    root = resolveScope(args, config, cwd).root;
  } catch {
    return args;
  }
  if (!isPathInside(ceiling, root)) {
    throw new Error(`${root} is outside what this server may read (${ceiling}); start dita-mcp with --root to widen it`);
  }
  return args;
}
