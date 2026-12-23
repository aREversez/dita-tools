#!/usr/bin/env node
// dita-mcp [--root <dir>] [--map <file>]... [--config <file>]
//
// An MCP server over stdio for one DITA project; write tools are opt-in. The tools are the server's; a tool call may name
// its own root and maps, and otherwise takes what is given here, else what dita-check.json says.
//
// stdout carries MCP messages only: a stray console.log would break the protocol. Errors go to stderr.

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { parseArgs, UsageError } from './args';
import { findConfig, loadConfig } from './config';
import { createServer, TOOL_NAMES } from './server';

const USAGE = `usage: dita-mcp [--root <dir>] [--map <file>]... [--config <file>] [--allow-write]

An MCP server over stdio for a DITA project, with ${TOOL_NAMES.length} read-only tools:
${TOOL_NAMES.join(', ')}.
When started with --allow-write, it also exposes rename_apply and links_apply.

options:
  --root <dir>     what may be read; a tool call can narrow it, never widen it;
                   default: the root of dita-check.json, else the repository of the
                   first map
  --map <file>     a map to start from, relative to the folder the server runs in;
                   may be given more than once
  --config <file>  read this config file; default: dita-check.json in the folder the
                   server runs in, if there is one
  --allow-write    expose rename_apply and links_apply; each rechecks the preview digest before writing.
                   Needs --root, or a root in dita-check.json: nothing outside it is written
  -h, --help       print this text
  -v, --version    print the version

exit code: 0 the client closed the connection, 2 the server could not start`;

function version(): string {
  const pkg: unknown = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8'));
  return typeof pkg === 'object' && pkg !== null && 'version' in pkg ? String((pkg as { version: unknown }).version) : 'unknown';
}

async function main(argv: string[]): Promise<void> {
  const args = parseArgs(argv);
  if (args.help) {
    process.stdout.write(`${USAGE}\n`);
    return;
  }
  if (args.version) {
    process.stdout.write(`${version()}\n`);
    return;
  }

  const cwd = process.cwd();
  const configFile = args.config !== undefined ? resolve(cwd, args.config) : findConfig(cwd);
  if (args.config !== undefined && configFile !== undefined && !existsSync(configFile)) throw new Error(`${args.config}: no such file`);

  const server = createServer({
    cwd,
    config: configFile === undefined ? undefined : loadConfig(configFile),
    defaults: {
      root: args.root === undefined ? undefined : resolve(cwd, args.root),
      maps: args.maps.map((map) => resolve(cwd, map)),
    },
    version: version(),
    allowWrite: args.allowWrite,
  });
  await server.connect(new StdioServerTransport());
}

main(process.argv.slice(2)).catch((err: unknown) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  if (err instanceof UsageError) process.stderr.write('run dita-mcp --help for the options\n');
  process.exitCode = 2;
});
