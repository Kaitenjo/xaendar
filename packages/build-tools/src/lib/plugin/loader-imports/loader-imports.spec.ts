import { describe, expect, it } from 'vitest';
import { createLoaderImportsPlugin } from './loader-imports';

/**
 * The hooks of the plugin, as Vite calls them.
 */
type Hooks = {
  renderChunk: { order: string, handler: (this: object, code: string, chunk: object, options: object, meta: object) => unknown },
  generateBundle: { order: string, handler: (this: object, options: object, bundle: object) => void }
};

describe('createLoaderImportsPlugin()', () => {
  const chunks = {
    'bootstrap-!~{001}~.js': { fileName: 'bootstrap-!~{001}~.js', imports: [], dynamicImports: ['shop-!~{002}~.js'], facadeModuleId: 'bootstrap', moduleIds: ['bootstrap'], modules: { bootstrap: { code: 'await import("./shop-!~{002}~.js");' } } },
    'shop-!~{002}~.js': { fileName: 'shop-!~{002}~.js', imports: ['bootstrap-!~{001}~.js', 'greeting-!~{003}~.js'], dynamicImports: [], facadeModuleId: 'shop', moduleIds: [], modules: {} },
    'greeting-!~{003}~.js': { fileName: 'greeting-!~{003}~.js', imports: [], dynamicImports: [], facadeModuleId: null, moduleIds: ['greeting'], modules: { greeting: { code: '' } } }
  };
  const code = 'import "./bootstrap-!~{001}~.js";\nimport { t as greet } from "./greeting-!~{003}~.js";\nexport { greet };';

  /**
   * Creates the plugin.
   *
   * @returns Functions running its hooks in an environment: on the code of a file of the build, then on the build written,
   * giving the imports of its files.
   */
  function createPlugin() {
    const { generateBundle, renderChunk } = createLoaderImportsPlugin() as unknown as Hooks;
    const getModuleInfo = () => ({ importedIds: [] });

    return {
      orders: [renderChunk.order, generateBundle.order],
      render: (environment: object, fileName: keyof typeof chunks, content: string) => renderChunk.handler.call({ environment, getModuleInfo }, content, chunks[fileName], {}, { chunks }),
      write: (environment: object) => {
        const bundle = {
          'bootstrap-a1.js': { type: 'chunk', fileName: 'bootstrap-a1.js', preliminaryFileName: 'bootstrap-!~{001}~.js', imports: [] as string[] },
          'shop-b2.js': { type: 'chunk', fileName: 'shop-b2.js', preliminaryFileName: 'shop-!~{002}~.js', imports: ['bootstrap-a1.js', 'greeting-c3.js'] },
          'greeting-c3.js': { type: 'chunk', fileName: 'greeting-c3.js', preliminaryFileName: 'greeting-!~{003}~.js', imports: [] as string[] },
          'bootstrap-d4.css': { type: 'asset', fileName: 'bootstrap-d4.css' }
        };
        generateBundle.handler.call({ environment }, {}, bundle);
        return Object.values(bundle).flatMap(file => 'imports' in file ? [file.imports] : []);
      }
    };
  }

  it('lets no file loaded on demand wait for the one waiting for it, whose source map it keeps', () => {
    const { orders, render } = createPlugin(), environment = {};

    expect(render(environment, 'shop-!~{002}~.js', code)).toEqual({ code: code.replace('import "./bootstrap-!~{001}~.js";', ' '.repeat(33)), map: null });
    expect(render(environment, 'bootstrap-!~{001}~.js', 'await import("./shop-!~{002}~.js");')).toBeUndefined();
    // On the code of Rolldown, then before Vite writes what each import() preloads
    expect(orders).toEqual(['pre', 'pre']);
  });

  it('takes the file out of the imports of the other one, from which Vite writes what its import() preloads', () => {
    const { render, write } = createPlugin(), environment = {};
    render(environment, 'shop-!~{002}~.js', code);
    render(environment, 'greeting-!~{003}~.js', 'export { greet as t };');

    expect(write(environment)).toEqual([[], ['greeting-c3.js'], []]);
  });

  it('leaves the files of another build of the process, and of the next one', () => {
    const { render, write } = createPlugin(), browser = {}, server = {};
    render(browser, 'shop-!~{002}~.js', code);

    expect(write(server)).toEqual([[], ['bootstrap-a1.js', 'greeting-c3.js'], []]);

    render(browser, 'shop-!~{002}~.js', code.replace('{ greet }', '{ greet, isOpen }').replace('import', 'import { t as isOpen } from'));

    expect(write(browser)).toEqual([[], ['bootstrap-a1.js', 'greeting-c3.js'], []]);
  });
});
