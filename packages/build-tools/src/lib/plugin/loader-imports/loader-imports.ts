import { perEnvironmentState, type Plugin } from 'vite';
import { removeLoaderImports } from '../../utils/loader-imports/loader-imports.utils';

/**
 * Creates the Vite plugin letting no file of a build loaded on demand wait for the one waiting for it (see
 * `removeLoaderImports`).
 *
 * It removes an import in `renderChunk`, where the names of the files are still to be computed from their code. What each
 * `import()` preloads is written later by Vite, from the imports of the files: `generateBundle` takes the ones removed out of
 * them, or the files loading that one would keep their name, which the browsers keep for good, with another content.
 *
 * @returns The plugin.
 */
export function createLoaderImportsPlugin(): Plugin {
  // A process may build for the browser and for the server at once, with the same names
  const getRemovedImports = perEnvironmentState(() => new Map<string, readonly string[]>());

  return {
    name: 'xaendar:loader-imports',
    renderChunk: {
      // On the code as Rolldown wrote it
      order: 'pre',
      handler(code, chunk, _options, { chunks }) {
        const { code: kept, removed } = removeLoaderImports(this, code, chunk, chunks);
        getRemovedImports(this).set(chunk.fileName, removed);
        // Nothing moved: the source map is still the right one
        return removed.length ? { code: kept, map: null } : undefined;
      }
    },
    generateBundle: {
      order: 'pre',
      handler(_options, bundle) {
        const files = Object.values(bundle).filter(file => file.type === 'chunk');
        const names = new Map(files.map(({ fileName, preliminaryFileName }) => [preliminaryFileName, fileName]));
        for (const file of files) {
          const removed = getRemovedImports(this).get(file.preliminaryFileName)?.map(name => names.get(name));
          if (removed?.length) {
            file.imports = file.imports.filter(name => !removed.includes(name));
          }
        }
      }
    }
  };
}
