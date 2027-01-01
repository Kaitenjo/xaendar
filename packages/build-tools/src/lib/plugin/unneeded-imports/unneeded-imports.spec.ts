import { describe, expect, it } from 'vitest';
import { createUnneededImportsPlugin } from './unneeded-imports';

/**
 * The hooks of the plugin, as Vite calls them.
 */
type Hooks = {
  outputOptions: { order: string, handler: (this: object, options: object) => void },
  renderChunk: { order: string, handler: (this: object, code: string, chunk: object, options: object, meta: object) => unknown },
  generateBundle: { order: string, handler: (this: object, options: object, bundle: object) => void }
};

describe('createUnneededImportsPlugin()', () => {
  const CHUNKS = {
    'bootstrap-!~{001}~.js': { fileName: 'bootstrap-!~{001}~.js', imports: [], facadeModuleId: 'bootstrap', moduleIds: ['bootstrap'], modules: { bootstrap: { code: 'await import("./shop-!~{002}~.js");' } } },
    'shop-!~{002}~.js': { fileName: 'shop-!~{002}~.js', imports: ['bootstrap-!~{001}~.js', 'greeting-!~{003}~.js', 'session-!~{004}~.js'], facadeModuleId: 'shop', moduleIds: [], modules: {} },
    'greeting-!~{003}~.js': { fileName: 'greeting-!~{003}~.js', imports: [], facadeModuleId: null, moduleIds: ['greeting'], modules: { greeting: { code: '' } } },
    'session-!~{004}~.js': { fileName: 'session-!~{004}~.js', imports: [], facadeModuleId: null, moduleIds: ['session'], modules: { session: { code: '' } } }
  };
  const IMPORTS = { bootstrap: 'import { t as hours } from "./bootstrap-!~{001}~.js";', session: 'import { t as user } from "./session-!~{004}~.js";' };
  const code = `${IMPORTS.bootstrap}\nimport { t as greet } from "./greeting-!~{003}~.js";\n${IMPORTS.session}\nexport { greet };`;

  /**
   * Creates the plugin.
   *
   * @returns Functions running its hooks in an environment: on the options of a build, on the code of a file (of a build of its
   * own, unless told), then on the build written, giving the imports of its files.
   */
  function createPlugin() {
    const { generateBundle, outputOptions, renderChunk } = createUnneededImportsPlugin() as unknown as Hooks;
    const getModuleInfo = (id: string) => ({ importedIds: id === 'shop' ? ['greeting'] : [] });

    return {
      orders: [outputOptions.order, renderChunk.order, generateBundle.order],
      configure: (environment: object, options: object) => outputOptions.handler.call({ environment }, options),
      render: (environment: object, fileName: keyof typeof CHUNKS, content: string, chunks = structuredClone(CHUNKS)) => renderChunk.handler.call({ environment, getModuleInfo }, content, CHUNKS[fileName], {}, { chunks }),
      write: (environment: object) => {
        const bundle = {
          'bootstrap-a1.js': { type: 'chunk', fileName: 'bootstrap-a1.js', preliminaryFileName: 'bootstrap-!~{001}~.js', imports: [] as string[] },
          'shop-b2.js': { type: 'chunk', fileName: 'shop-b2.js', preliminaryFileName: 'shop-!~{002}~.js', imports: ['bootstrap-a1.js', 'greeting-c3.js', 'session-d4.js'] },
          'greeting-c3.js': { type: 'chunk', fileName: 'greeting-c3.js', preliminaryFileName: 'greeting-!~{003}~.js', imports: [] as string[] },
          'session-d4.js': { type: 'chunk', fileName: 'session-d4.js', preliminaryFileName: 'session-!~{004}~.js', imports: [] as string[] },
          'bootstrap-e5.css': { type: 'asset', fileName: 'bootstrap-e5.css' }
        };
        generateBundle.handler.call({ environment }, {}, bundle);
        return Object.values(bundle).flatMap(file => 'imports' in file ? [file.imports] : []);
      }
    };
  }

  /**
   * Writes the code of the file without some of its imports.
   *
   * @param names - The names of the files.
   * @returns What the plugin gives for it: the same source map.
   */
  function without(...names: (keyof typeof IMPORTS)[]): object {
    return { code: names.reduce((text, name) => text.replace(IMPORTS[name], ' '.repeat(IMPORTS[name].length)), code), map: null };
  }

  it('removes the imports a file loaded on demand has no need of, and keeps its source map', () => {
    const { configure, orders, render } = createPlugin(), environment = {};
    configure(environment, { codeSplitting: true });

    expect(render(environment, 'shop-!~{002}~.js', code)).toEqual(without('bootstrap', 'session'));
    expect(render(environment, 'bootstrap-!~{001}~.js', 'await import("./shop-!~{002}~.js");')).toBeUndefined();
    // With the options of every plugin, on the code of Rolldown, then before Vite writes what each import() preloads
    expect(orders).toEqual(['post', 'pre', 'pre']);
  });

  it.each([
    ['codeSplitting', { codeSplitting: { groups: [{ name: 'app', test: /src/ }] } }],
    ['advancedChunks', { advancedChunks: { groups: [{ name: 'app', test: /src/ }] } }],
    ['manualChunks', { manualChunks: () => 'app' }]
  ])('leaves the one of a file that %s may have made, in that build alone', (_option, options) => {
    const { configure, render } = createPlugin(), browser = {}, server = {};
    configure(browser, options);
    // The other outputs of the same build
    configure(browser, { codeSplitting: true });
    configure(server, { codeSplitting: false });

    expect(render(browser, 'shop-!~{002}~.js', code)).toEqual(without('bootstrap'));
    expect(render(server, 'shop-!~{002}~.js', code)).toEqual(without('bootstrap', 'session'));
  });

  it('takes the files out of the imports of the other one, from which Vite writes what its import() preloads', () => {
    const { render, write } = createPlugin(), environment = {};
    render(environment, 'shop-!~{002}~.js', code);
    render(environment, 'greeting-!~{003}~.js', 'export { greet as t };');

    expect(write(environment)).toEqual([[], ['greeting-c3.js'], [], []]);
  });

  it('takes them out of the files of the build too, from which Vite computes the names with an import map', () => {
    const { render } = createPlugin(), chunks = structuredClone(CHUNKS);
    for (const fileName of ['shop-!~{002}~.js', 'bootstrap-!~{001}~.js'] as const) {
      render({}, fileName, code, chunks);
    }

    expect(Object.values(chunks).map(({ imports }) => imports)).toEqual([[], ['greeting-!~{003}~.js'], [], []]);
  });

  it('leaves the files of another build of the process, and of the next one', () => {
    const { render, write } = createPlugin(), browser = {}, server = {};
    render(browser, 'shop-!~{002}~.js', code);

    expect(write(server)).toEqual([[], ['bootstrap-a1.js', 'greeting-c3.js', 'session-d4.js'], [], []]);

    render(browser, 'shop-!~{002}~.js', code.replace('{ greet }', '{ greet, hours, user }'));

    expect(write(browser)).toEqual([[], ['bootstrap-a1.js', 'greeting-c3.js', 'session-d4.js'], [], []]);
  });
});
