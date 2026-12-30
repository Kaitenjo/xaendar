import type { Rolldown } from 'vite';
import { describe, expect, it } from 'vitest';
import { createStartPreloads, findStartModules } from './start-modules.utils';

/**
 * A module of a build: its source, and what the build tells of it.
 */
type TestModule = { source?: string, imports?: string[], dynamic?: string[], entry?: boolean };

/**
 * Finds the modules an application loads as it starts.
 *
 * @param modules - The modules of the build, by their paths.
 * @returns The modules found, by their entry.
 */
const find = async (modules: Record<string, TestModule>): Promise<Record<string, string[]>> => Object.fromEntries(await findStartModules({
  getModuleIds: () => Object.keys(modules).values(),
  getModuleInfo: (id: string) => modules[id] ? { isEntry: !!modules[id].entry, importedIds: modules[id].imports ?? [], dynamicallyImportedIds: modules[id].dynamic ?? [] } : null,
  resolve: async (specifier: string) => specifier === './missing' ? null : { id: specifier.replace(/^\.\/(.*)$/, '/src/$1.ts') }
} as unknown as Parameters<typeof findStartModules>[0], { readFile: path => modules[path]?.source }));

describe('findStartModules()', () => {
  it('follows the imports on demand of the entry, then the ones of the modules they load', async () => {
    expect(await find({
      '/src/index.html': { entry: true, imports: ['/src/main.ts'] },
      '/src/main.ts': { source: 'loadSignals();\nawait import("./bootstrap");', imports: ['/node_modules/lib.js'], dynamic: ['/src/bootstrap.ts'] },
      '/src/bootstrap.ts': { source: 'const { routes } = await import(`./routes`);\nstart(routes);\nawait import("./root");', dynamic: ['/src/routes.ts', '/src/root.ts'] },
      '/src/routes.ts': { source: 'export const routes = [{ path: "/", load: () => import("./home") }];', dynamic: ['/src/home.ts'] },
      '/src/root.ts': { source: 'import("./bootstrap");', dynamic: ['/src/bootstrap.ts'] },
      '/src/home.ts': {},
      '/node_modules/lib.js': { source: 'import("./extra");', dynamic: ['/src/extra.ts'] }
    })).toEqual({ '/src/index.html': ['/src/bootstrap.ts', '/src/routes.ts', '/src/root.ts'] });
  });

  it('leaves out what only runs at times', async () => {
    const dynamic = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k'].map(name => `/src/${name}.ts`);
    const source = `
      if (await import('./a')) { import('./b'); }
      (await import('./c')) ? import('./b') : import('./b');
      import('./d') && import('./b');
      import('./e') ?? import('./b');
      import('./f') || import('./b');
      try { const all = await Promise.all([import('./g'), import('./h')]) } catch { import('./b'); }
      switch (import('./i')) { case 1: import('./b'); }
      for (const page of pages) { import('./b'); }
      const load = () => import('./b');
      class Page { module = import('./b'); }
      const sum = 1 + (await import('./j')).value;
      import('./' + name); import(); import('./missing'); import('./outside');`;

    expect(await find({ '/src/main.ts': { entry: true, source, dynamic } })).toEqual({ '/src/main.ts': ['a', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'].map(name => `/src/${name}.ts`) });
  });

  it('finds none in an entry loading nothing on demand, nor in a module which is no file', async () => {
    expect(await find({ '/src/main.ts': { entry: true, source: 'start();', imports: ['\0virtual:x', 'https://cdn.example/x.js'] }, '\0virtual:x': { dynamic: ['/src/a.ts'] } })).toEqual({});
  });
});

describe('createStartPreloads()', () => {
  /**
   * Builds a chunk.
   */
  const chunk = (fileName: string, facadeModuleId: string | null, imports: string[] = [], moduleIds: string[] = []): Rolldown.OutputChunk => ({ type: 'chunk', fileName, facadeModuleId, imports, moduleIds }) as unknown as Rolldown.OutputChunk;
  const entry = chunk('assets/index.js', '/src/index.html', ['assets/common.js']);
  const bundle = Object.fromEntries([
    entry,
    chunk('assets/common.js', null, [], ['/src/root.ts']),
    chunk('assets/bootstrap.js', '/src/bootstrap.ts', ['assets/common.js', 'assets/outlet.js']),
    chunk('assets/outlet.js', null, [], ['/src/routes.ts']),
    chunk('assets/root.js', '/src/root.ts', ['assets/common.js'])
  ].map(file => [file.fileName, file])) as Rolldown.OutputBundle;
  const hrefs = (html: string, modules: string[]): unknown[] => createStartPreloads(html, entry, bundle, modules).map(({ attrs }) => attrs!.href);

  it('preloads the chunk of each module with its imports, but for the ones the page loads', () => {
    expect(hrefs('<script type="module" src="/assets/index.js"></script>', ['/src/bootstrap.ts', '/src/root.ts', '/src/routes.ts', '/src/dropped.ts'])).toEqual(['/assets/bootstrap.js', '/assets/outlet.js', '/assets/root.js']);
  });

  it('writes the URLs as the ones of the scripts of the page', () => {
    expect(hrefs('<p title="x"></p><script type="module" src="../assets/index.js"></script>', ['/src/root.ts'])).toEqual(['../assets/root.js']);
    // An entry only importing others is written as their scripts
    expect(hrefs('<script type="module" src="https://cdn.example/app/assets/common.js"></script>', ['/src/root.ts'])).toEqual(['https://cdn.example/app/assets/root.js']);
    expect(hrefs('<script type="module" src="/assets/index.js?v=1"></script>', ['/src/root.ts'])).toEqual([]);
  });
});
