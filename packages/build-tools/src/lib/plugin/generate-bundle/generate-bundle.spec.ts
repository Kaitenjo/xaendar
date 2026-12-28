import { describe, expect, it, vi } from 'vitest';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { getClientModuleFiles } from '../../registry/client-module-registry/client-module-registry';
import { createGenerateBundleHook } from './generate-bundle';

/**
 * The page Vite writes for the build of the browser.
 */
const PAGE = '<html><head><script type="module" src="/app/assets/index-x.js"></script></head></html>';

/**
 * Runs the hook on a bundle holding a page, the chunk of its application and the ones of two catalogs, as Vite does.
 *
 * @param bases - The path of each locale, `undefined` when the URLs do not tell it.
 * @returns The files left in the bundle, and the ones written.
 */
function run(bases: Record<string, string> | undefined) {
  const bundle: Record<string, object> = {
    'assets/index-x.js': { type: 'chunk', fileName: 'assets/index-x.js', moduleIds: ['/src/main.ts'] },
    'assets/messages-ar-x.js': { type: 'chunk', fileName: 'assets/messages-ar-x.js', moduleIds: ['\0virtual:xaendar-i18n/messages-ar'] },
    'assets/style.css': { type: 'asset', fileName: 'assets/style.css', source: '' },
    'index.html': { type: 'asset', fileName: 'index.html', source: PAGE }
  };
  const emitFile = vi.fn();
  // No page of the application loads the catalog of French: nothing imports the locales
  const state = { i18nRuntime: { bases, catalogs: new Map([['ar', '{}'], ['fr', '{}']]) } } as unknown as XaendarPluginState;
  const hook = createGenerateBundleHook(state) as unknown as (this: object, options: object, bundle: object) => void;
  hook.call({ emitFile, environment: { config: { base: '/app/' } } }, {}, bundle);
  return { files: Object.keys(bundle), emitted: emitFile.mock.calls.map(([file]) => file as { fileName: string, source: string }) };
}

describe('createGenerateBundleHook()', () => {
  it('writes the page of each locale into its folder, with the preload of its catalog, in place of the one of the root', () => {
    const { files, emitted } = run({ en: '/app/en/', ar: '/app/ar/', fr: '/app/fr/' });

    expect(files).toEqual(['assets/index-x.js', 'assets/messages-ar-x.js', 'assets/style.css']);
    expect(emitted).toEqual([
      { type: 'asset', fileName: 'en/index.html', source: '<html lang="en" dir="ltr"><head><base href="/app/en/"><script type="module" src="/app/assets/index-x.js"></script></head></html>' },
      { type: 'asset', fileName: 'ar/index.html', source: '<html lang="ar" dir="rtl"><head><base href="/app/ar/"><link rel="modulepreload" crossorigin href="/app/assets/messages-ar-x.js"><script type="module" src="/app/assets/index-x.js"></script></head></html>' },
      { type: 'asset', fileName: 'fr/index.html', source: '<html lang="fr" dir="ltr"><head><base href="/app/fr/"><script type="module" src="/app/assets/index-x.js"></script></head></html>' }
    ]);
  });

  it('leaves the page alone when the URLs do not tell the locale', () => {
    expect(run(undefined)).toEqual({ files: ['assets/index-x.js', 'assets/messages-ar-x.js', 'assets/style.css', 'index.html'], emitted: [] });
  });

  it('keeps the files of the modules of the browser for the build of the server, only with the rendering on the server', () => {
    const generate = (state: object, consumer: string, fileName: string) => {
      const bundle = { [fileName]: { type: 'chunk', fileName, imports: [], dynamicImports: [], isEntry: false, modules: { '/src/page.ts': { code: 'page' } } } };
      const hook = createGenerateBundleHook(state as XaendarPluginState) as unknown as (this: object, options: object, bundle: object) => void;
      hook.call({ environment: { config: { base: '/app/', consumer } } }, {}, bundle);
      return getClientModuleFiles('/src/page.ts');
    };
    const ssr = { entry: 'src/entry-server' };

    expect(generate({}, 'client', 'a.js')).toBeUndefined();
    expect(generate({ ssr }, 'client', 'b.js')).toEqual(['/app/b.js']);
    expect(generate({ ssr }, 'server', 'c.js')).toEqual(['/app/b.js']);
  });
});
