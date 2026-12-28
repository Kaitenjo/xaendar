import { existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Finds the module of the worker this package publishes next to its plugin, or its source in the repository.
 *
 * @param dir - The folder of the module of the plugin.
 * @returns Its path.
 */
export function findWorkerModule(dir: string = import.meta.dirname): string {
  return [join(dir, 'worker.js'), join(dir, '../../worker/index.ts')].find(path => existsSync(path))!;
}
