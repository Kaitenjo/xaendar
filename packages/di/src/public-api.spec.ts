import { resolve } from 'node:path';
import { build, type Rolldown } from 'vite';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * The checks of the declarations and the explanations of the errors a build for development holds, which one for
 * production leaves out.
 */
const DEV_CODE = ['xaendar.fixtureProviders', 'findInFixture', 'checkMultiple', 'checkStarting', 'which an injector out of the DOM never starts', 'checkHeldCallbacks', 'findUndefinedAncestor', 'getName', 'is called while no provider creates a value', 'before being connected', 'is not defined yet', 'holds initializers or waits for them', 'give multi: true to all of them'];

/**
 * What a build for production still checks and tells: what protects the state of the injector.
 */
const PRODUCTION_CODE = ['assertNoRootValue', 'createInjector(): initializers refused', 'providers already given', 'provideRoot(): called twice', 'No provider of', 'Circular dependency'];

/**
 * What only `@xaendar/ssr` calls: the start of the injectors of a DOM calling no `connectedCallback`, and the disposal of
 * the values of a page.
 */
const SERVER_CODE = ['xaendar.connected', 'function connected(', 'logRejection', 'xaendar.disposed', 'disposeProviders'];

/**
 * The package as it is published: a module whose constants are written `var`, which the bundler of an application folds
 * in fewer expressions than the `const` of the sources.
 */
let published: string;

/**
 * Bundles a module importing the given exports of the package published as the plugin of `@xaendar/build-tools` bundles an
 * application, with the flags of the development and of the server defined as given: minified, the names kept, without
 * comments, which may name what the code left out. The module exports them, as the chunk several pages loaded on demand
 * share.
 */
async function bundle(exports: string[], { dev = false, server = false } = {}): Promise<string> {
  const output = await build({
    configFile: false,
    logLevel: 'silent',
    define: { __XAENDAR_DEV__: String(dev), __XAENDAR_SERVER__: String(server) },
    plugins: [{
      name: 'entry',
      resolveId: id => id === 'entry' ? '\0entry' : id === '@xaendar/di' ? 'xaendar-di.js' : null,
      load: id => id === '\0entry' ? `export { ${exports.join(', ')} } from '@xaendar/di';` : id === 'xaendar-di.js' ? published : null
    }],
    build: { write: false, minify: false, rolldownOptions: { input: 'entry', preserveEntrySignatures: 'strict', output: { comments: false, minify: { compress: true, mangle: false } } } }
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
  beforeAll(async () => {
    const [{ output: [chunk] }] = await build({
      configFile: false,
      logLevel: 'silent',
      resolve: { tsconfigPaths: true },
      build: { write: false, minify: false, lib: { entry: resolve(import.meta.dirname, 'public-api.ts'), formats: ['es'] } }
    }) as Rolldown.RolldownOutput[];
    published = chunk.code;
  });

  it('holds a token alone for a module declaring tokens only: the package runs nothing when imported', async () => {
    const code = await bundle(['DIToken'], { server: true });
    expect(found(code, ['disposeProviders', 'injectInto', 'WeakMap', 'globalThis', 'Symbol.for'])).toEqual([]);
    expect(code).toContain('DIToken=class');
  });

  it('holds the map of the providers of the tests alone with a token, in development', async () => {
    const code = await bundle(['DIToken'], { dev: true, server: true });
    expect(found(code, ['disposeProviders', 'injectInto', 'findInFixture', 'xaendar.fixtureProviders'])).toEqual(['xaendar.fixtureProviders']);
  });

  it('leaves the checks of the declarations and the explanations of the errors out of a build for production', async () => {
    const exports = ['Provide', 'Inject', 'inject', 'provideRoot', 'provideInitializer', 'waitForInitializers', 'createInjector', 'provideOn'];
    expect(found(await bundle(exports, { dev: true }), DEV_CODE)).toEqual(DEV_CODE);
    const production = await bundle(exports);
    expect(found(production, DEV_CODE)).toEqual([]);
    expect(found(production, PRODUCTION_CODE)).toEqual(PRODUCTION_CODE);
  });

  it('holds what the rendering on the server calls only in the bundle of the server', async () => {
    const exports = ['Provide', 'ProvideIn', 'Inject', 'inject', 'provideRoot', 'provideInitializer'];
    expect(found(await bundle(exports), SERVER_CODE)).toEqual([]);
    expect(found(await bundle(exports, { server: true }), SERVER_CODE)).toEqual(SERVER_CODE);
  });

  it('holds what starts the injectors only for a module creating initializers, and what the ones it creates need', async () => {
    const ROOT = ['startRoot', 'callInitializer'];
    const CLASS = ['startOnConnection', 'startInjector', 'aboveOf'];
    const WAITING = ['holdConnection', 'startHeld', 'readiness'];
    const all = [...ROOT, ...CLASS, ...WAITING];
    const exports = ['Provide', 'ProvideIn', 'Inject', 'inject', 'provideRoot', 'disposeProviders'];
    expect(found(await bundle(exports), all)).toEqual([]);
    expect(found(await bundle([...exports, 'provideRootInitializer']), all)).toEqual(ROOT);
    expect(found(await bundle([...exports, 'provideInitializer']), all)).toEqual([...ROOT, ...CLASS]);
    expect(found(await bundle([...exports, 'provideInitializer', 'waitForInitializers']), all)).toEqual(all);
  });

  it('holds the injectors out of the DOM only for a module importing them', async () => {
    const OUT_OF_DOM = ['createInjector', 'provideOn', 'OutOfDomInjector', 'injectorClassOf', 'findLinked'];
    expect(found(await bundle(['Provide', 'Inject', 'inject', 'provideRoot', 'disposeProviders']), OUT_OF_DOM)).toEqual([]);
    expect(found(await bundle(['createInjector', 'provideOn']), OUT_OF_DOM)).toEqual(OUT_OF_DOM);
  });
});
