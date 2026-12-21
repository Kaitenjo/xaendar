import { resolve } from 'node:path';
import { build, type Rolldown } from 'vite';
import { describe, expect, it } from 'vitest';

/**
 * The checks of the declarations and the explanations of the errors a build for development holds, which one for
 * production leaves out.
 */
const DEV_CODE = ['checkMultiple', 'which an injector out of the DOM never starts', 'checkHeldCallbacks', 'findUndefinedAncestor', 'getName', 'is called while no provider creates a value', 'before being connected', 'is not defined yet', 'holds initializers or waits for them', 'give multi: true to all of them'];

/**
 * What a build for production still checks and tells: what protects the state of the injector.
 */
const PRODUCTION_CODE = ['assertNoRootValue', 'createInjector(): initializers refused', 'providers already given', 'provideRoot(): called twice', 'No provider of', 'Circular dependency'];

/**
 * Bundles a module importing the given exports of the package as the plugin of `@xaendar/build-tools` bundles an
 * application, with the flag of the development defined as given, without comments, which may name what the code left
 * out.
 */
async function bundle(exports: string[], dev: boolean): Promise<string> {
  const entry = resolve(import.meta.dirname, 'public-api.ts');
  const output = await build({
    configFile: false,
    logLevel: 'silent',
    define: { __XAENDAR_DEV__: String(dev) },
    resolve: { tsconfigPaths: true },
    plugins: [{
      name: 'entry',
      resolveId: id => id === 'entry' ? '\0entry' : null,
      load: id => id === '\0entry' ? `export { ${exports.join(', ')} } from '${entry}';` : null
    }],
    build: { write: false, minify: false, rolldownOptions: { input: 'entry', preserveEntrySignatures: 'strict', output: { comments: false } } }
  }) as Rolldown.RolldownOutput;
  return output.output.map(chunk => chunk.type === 'chunk' ? chunk.code : '').join('');
}

/**
 * Tells which of the given names a bundle holds.
 */
function found(code: string, names: readonly string[]): string[] {
  return names.filter(name => code.includes(name));
}

describe('the bundle of @xaendar/di', () => {
  it('holds a token alone for a module declaring tokens only: the package runs nothing when imported', async () => {
    const code = await bundle(['DIToken'], false);
    expect(found(code, ['disposeProviders', 'injectInto', 'WeakMap', 'globalThis', 'Symbol.for'])).toEqual([]);
    expect(code).toContain('DIToken = class');
  });

  it('leaves the checks of the declarations and the explanations of the errors out of a build for production', async () => {
    const exports = ['Provide', 'Inject', 'inject', 'provideRoot', 'provideInitializer', 'createInjector', 'provideOn'];
    expect(found(await bundle(exports, true), DEV_CODE)).toEqual(DEV_CODE);
    const production = await bundle(exports, false);
    expect(found(production, DEV_CODE)).toEqual([]);
    expect(found(production, PRODUCTION_CODE)).toEqual(PRODUCTION_CODE);
  });

  it('holds the injectors out of the DOM only for a module importing them', async () => {
    const OUT_OF_DOM = ['createInjector', 'provideOn', 'OutOfDomInjector', 'injectorClassOf', 'findLinked'];
    expect(found(await bundle(['Provide', 'Inject', 'inject', 'provideRoot', 'disposeProviders'], false), OUT_OF_DOM)).toEqual([]);
    expect(found(await bundle(['createInjector', 'provideOn'], false), OUT_OF_DOM)).toEqual(OUT_OF_DOM);
  });
});
