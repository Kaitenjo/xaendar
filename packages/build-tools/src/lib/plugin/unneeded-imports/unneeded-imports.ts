import { perEnvironmentState, type Environment, type Plugin } from 'vite';
import { removeUnneededImports } from '../../utils/unneeded-imports/unneeded-imports.utils';

/**
 * Creates the Vite plugin removing from the files of a build loaded on demand the imports of files they do not need, which
 * may be waiting for them (see `removeUnneededImports`).
 *
 * It removes an import in `renderChunk`, where the names of the files are still to be computed from their code. What each
 * `import()` preloads is written later by Vite, from the imports of the files: `generateBundle` takes the ones removed out of
 * them, or the files loading that one would keep their name, which the browsers keep for good, with another content.
 *
 * @returns The plugin.
 */
export function createUnneededImportsPlugin(): Plugin {
  // A process may build for the browser and for the server at once, with the same names
  const getRemovedImports = perEnvironmentState(() => new Map<string, readonly string[]>());
  // The ones whose configuration puts modules together by itself
  const groupedEnvironments = new WeakSet<Environment>();

  return {
    name: 'xaendar:unneeded-imports',
    outputOptions: {
      // With what the other plugins set
      order: 'post',
      handler({ advancedChunks, codeSplitting, manualChunks }) {
        if (typeof codeSplitting === 'object' || advancedChunks || manualChunks) {
          groupedEnvironments.add(this.environment);
        }
      }
    },
    renderChunk: {
      // On the code as Rolldown wrote it
      order: 'pre',
      handler(code, chunk, _options, { chunks }) {
        const { code: kept, removed } = removeUnneededImports(this, code, chunk, chunks, groupedEnvironments.has(this.environment));
        getRemovedImports(this).set(chunk.fileName, removed);
        if (removed.length) {
          // With `build.chunkImportMap` Vite computes from here the names of the files loading this one
          Reflect.defineProperty(chunks[chunk.fileName], 'imports', { value: chunk.imports.filter(name => !removed.includes(name)) });
          // Nothing moved: the source map is still the right one
          return { code: kept, map: null };
        }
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
