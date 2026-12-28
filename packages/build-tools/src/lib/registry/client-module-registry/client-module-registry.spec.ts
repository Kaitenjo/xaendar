import type { Rolldown } from 'vite';
import { describe, expect, it } from 'vitest';
import { getClientModuleFiles, registerClientModules } from './client-module-registry';

/**
 * Creates a chunk of a build.
 */
const chunk = (fileName: string, modules: Record<string, string | null>, imports: string[] = [], isEntry = false, dynamicImports: string[] = []) => ({
  type: 'chunk', fileName, imports, isEntry, dynamicImports, modules: Object.fromEntries(Object.entries(modules).map(([id, code]) => [id, { code }]))
});

/**
 * The bundle of an application: an entry loading a chunk it shares, two pages loaded on demand sharing another one.
 */
const bundle = Object.fromEntries([
  chunk('index.js', { '/src/main.ts': 'main' }, ['common.js', 'https://cdn.example/lib.js'], true, ['home.js', 'about.js']),
  chunk('common.js', { '/src/button.ts': 'button' }),
  chunk('home.js', { '/src/home.ts': 'home', '/src/static.ts': null }, ['common.js', 'card.js']),
  chunk('about.js', { '/src/about.ts': 'about' }, ['card.js']),
  chunk('card.js', { '/src/card.ts': 'card' }, ['about.js']),
  { type: 'asset', fileName: 'index.html' }
].map(file => [file.fileName, file])) as unknown as Rolldown.OutputBundle;

describe('client-module-registry', () => {
  it('gives the chunk of a module and the ones it imports, without the ones the page loads by itself', () => {
    registerClientModules(bundle, '/app/');

    expect(getClientModuleFiles('/src/home.ts')).toEqual(['/app/home.js', '/app/card.js', '/app/about.js']);
    expect(getClientModuleFiles('/src/card.ts')).toEqual(['/app/card.js', '/app/about.js']);
    expect(getClientModuleFiles('/src/main.ts')).toBeUndefined();
    expect(getClientModuleFiles('/src/button.ts')).toBeUndefined();
  });

  it('gives every module the chunk the entry starts the application with, the only one the page imports by itself', () => {
    const application = Object.fromEntries([
      chunk('index.js', { '/src/main.ts': 'main' }, ['common.js'], true, ['bootstrap.js']),
      chunk('common.js', {}),
      chunk('bootstrap.js', { '/src/bootstrap.ts': 'bootstrap' }, ['common.js', 'root.js'], false, ['home.js']),
      chunk('root.js', { '/src/root.ts': 'root' }),
      chunk('home.js', { '/src/home.ts': 'home' }, ['root.js'])
    ].map(file => [file.fileName, file])) as unknown as Rolldown.OutputBundle;

    registerClientModules(application, '/');

    expect(getClientModuleFiles('/src/root.ts')).toEqual(['/bootstrap.js', '/root.js']);
    expect(getClientModuleFiles('/src/home.ts')).toEqual(['/bootstrap.js', '/root.js', '/home.js']);
  });

  it('knows no module leaving no code in the bundle, as a static component', () => {
    registerClientModules(bundle, '/');

    expect(getClientModuleFiles('/src/static.ts')).toBeUndefined();
  });

  it('forgets the build before, and registers nothing under a relative base', () => {
    registerClientModules(bundle, 'https://cdn.example/');
    expect(getClientModuleFiles('/src/about.ts')).toEqual(['https://cdn.example/about.js', 'https://cdn.example/card.js']);

    registerClientModules(bundle, './');
    expect(getClientModuleFiles('/src/about.ts')).toBeUndefined();
  });
});
