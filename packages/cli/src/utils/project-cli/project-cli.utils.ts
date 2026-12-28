import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

/**
 * Finds the CLI installed in the project the working folder belongs to, which runs the command in place of another one (installed
 * globally): the compiler extensions the project installs work with its copy of the compiler, and its version is the one its
 * packages are made for.
 *
 * @param current - The path of the module of the CLI running.
 * @returns The path of the module of the CLI of the project, or `undefined` when it is the one running, or there is none.
 */
export function findProjectCli(current: string): string | undefined {
  let path: string;
  try {
    path = realpathSync(createRequire(resolve('package.json')).resolve('@xaendar/cli'));
  } catch {
    // No project, one without the CLI, one whose dependencies are not installed, or a working folder removed
    return undefined;
  }

  return path === realpathSync(current) ? undefined : path;
}
