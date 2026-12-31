import { describe, expect, it } from 'vitest';
import { createRenderChunkHook } from './render-chunk';

describe('createRenderChunkHook()', () => {
  it('lets no file loaded on demand wait for the one waiting for it, whose source map it keeps', () => {
    const chunks = {
      'bootstrap.js': { fileName: 'bootstrap.js', imports: [], dynamicImports: ['shop.js'], isEntry: true, facadeModuleId: 'bootstrap', moduleIds: ['bootstrap'], modules: { bootstrap: { code: 'await import("./shop.js");' } } },
      'shop.js': { fileName: 'shop.js', imports: ['bootstrap.js'], dynamicImports: [], isEntry: false, facadeModuleId: 'shop', moduleIds: [], modules: {} }
    };
    const hook = createRenderChunkHook() as unknown as (this: object, code: string, chunk: object, options: object, meta: object) => unknown;
    const run = (fileName: keyof typeof chunks, code: string) => hook.call({ getModuleInfo: (id: string) => ({ importedIds: [], dynamicallyImportedIds: id === 'bootstrap' ? ['shop'] : [] }) }, code, chunks[fileName], {}, { chunks });

    expect(run('shop.js', 'import "./bootstrap.js";\nexport const greet = 1;')).toEqual({ code: `${' '.repeat(24)}\nexport const greet = 1;`, map: null });
    expect(run('bootstrap.js', 'await import("./shop.js");')).toBeUndefined();
  });
});
