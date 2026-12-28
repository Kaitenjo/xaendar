import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { onTestFinished } from 'vitest';
import { resolvePosixPath } from '../utils/path/path.utils';

/**
 * Writes a project in a temporary folder, removed once the test ends.
 *
 * @param files - The text of each file, by its path in the project.
 * @returns The path of the folder.
 */
export function createTemporaryProject(files: Readonly<Record<string, string>>): string {
  const dir = resolvePosixPath(realpathSync(mkdtempSync(join(tmpdir(), 'xaendar-tokens-'))));
  onTestFinished(() => rmSync(dir, { recursive: true }));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, dirname(path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }

  return dir;
}
