import type { HookHandler, Plugin } from 'vite';
import { removeLoaderImports } from '../../utils/loader-imports/loader-imports.utils';

/**
 * Vite plugin `renderChunk` hook: in every build, no file loaded on demand waits for the one waiting for it (see
 * `removeLoaderImports`). In this hook the names of the files are still to be computed from their code.
 *
 * @returns The `renderChunk` hook handler.
 */
export function createRenderChunkHook(): NonNullable<HookHandler<Plugin['renderChunk']>> {
  return function renderChunk(code, chunk, _options, { chunks }) {
    const kept = removeLoaderImports(this, code, chunk, chunks);
    // Nothing moved: the source map is still the right one
    return kept === code ? undefined : { code: kept, map: null };
  };
}
