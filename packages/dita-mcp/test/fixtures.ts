// The small project the tool tests ask about, and the paths of the package, from the compiled test folder.

import { join, resolve } from 'node:path';
import { loadConfig, type Config } from '../src/config';

export function fixture(...parts: string[]): string {
  return resolve(__dirname, '..', '..', 'fixtures', ...parts);
}

/** fixtures/project: a guide with a key, a broken reference, an orphan topic and a spare image. */
export const projectDir = fixture('project');

export function projectConfig(): Config {
  return loadConfig(join(projectDir, 'dita-check.json'));
}
