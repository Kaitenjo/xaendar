import { createComponentDescriber, xaendarPlugin } from '@xaendar/build-tools';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPlugins, createProjectDescriber, createProjectPlugins } from './plugins';

vi.mock('@rolldown/plugin-babel', () => ({
  default: vi.fn((options: unknown) => ({ name: 'babel', options }))
}));

vi.mock('@xaendar/build-tools', () => ({
  createComponentDescriber: vi.fn(() => async () => ({})),
  xaendarPlugin: vi.fn(() => [{ name: 'xaendar:source' }, { name: 'xaendar' }])
}));

/**
 * Temporary project directory the plugins are created from.
 */
let projectDir: string;

beforeEach(() => {
  vi.clearAllMocks();
  projectDir = mkdtempSync(join(tmpdir(), 'xaendar-plugins-'));
  vi.spyOn(process, 'cwd').mockReturnValue(projectDir);
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(projectDir, { recursive: true, force: true });
});

describe('createPlugins()', () => {
  it('creates the babel plugin and the one of the decorators, followed by the xaendar plugin and the plugins of the paths and of the cache', () => {
    const plugins = createPlugins();

    expect(plugins.flat(2).map(plugin => (plugin as { name: string }).name)).toEqual(['babel', 'xaendar:decorator-helper', 'xaendar:source', 'xaendar', 'xaendar:library-tokens', 'xaendar:tsconfig-paths', 'xaendar:cache']);
    expect(xaendarPlugin).toHaveBeenCalledTimes(1);
  });

  it('keeps the packages of the libraries of a workspace when the application is built', () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ name: 'ws', libs: { '@acme/ui': { root: 'libraries/ui' } } }));

    expect(createPlugins().flat(2).map(plugin => (plugin as { name: string }).name)).toContain('xaendar:library-folders');
  });

  it('adds the plugin of the service worker to a project having one', () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ pwa: true }));

    expect(createPlugins().flat().map(plugin => (plugin as { name: string }).name)).toContain('xaendar-pwa');
  });

  it('tells the xaendar plugin to report what keeps the components in the bundle', () => {
    createPlugins(true);

    expect(xaendarPlugin).toHaveBeenCalledWith(expect.objectContaining({ staticReport: true }));
  });

  it('tells the xaendar plugin the locale to compile in, none by default', () => {
    createPlugins(undefined, { locale: 'it', catalog: { a: 'b' }, missing: 'error' });
    createPlugins();

    expect(vi.mocked(xaendarPlugin).mock.calls[0][0]!.i18n).toEqual({ locale: 'it', catalog: { a: 'b' }, missing: 'error' });
    expect(vi.mocked(xaendarPlugin).mock.calls[1][0]!.i18n).toBeUndefined();
  });

  it('gives the xaendar plugin the checks of the modules another build shares', () => {
    const moduleChecks = new Map();
    createPlugins(undefined, undefined, undefined, moduleChecks);

    expect(vi.mocked(xaendarPlugin).mock.calls[0][0]!.moduleChecks).toBe(moduleChecks);
  });

  it('adds the devtools when the command asks for them, unless the project turns them off', () => {
    createPlugins(undefined, undefined, true);
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ name: 'app', devtools: false }));
    createPlugins(undefined, undefined, true);
    createPlugins();

    expect(vi.mocked(xaendarPlugin).mock.calls.map(([options]) => options!.devtools)).toEqual([true, false, undefined]);
  });

  it('passes the custom elements declared in the xaendar.json of the project to the xaendar plugin', () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ name: 'app', customElements: ['sl-*'] }));
    createPlugins();

    expect(xaendarPlugin).toHaveBeenCalledWith({ customElements: ['sl-*'] });
  });

  it('passes the compiler extensions listed in the xaendar.json of the project to the xaendar plugin, which loads them with the ones of the dependencies', () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ name: 'app', compilerExtensions: ['@acme/xaendar-forms', './tools/compiler.js'] }));
    createPlugins();

    expect(xaendarPlugin).toHaveBeenCalledWith({ compilerExtensions: ['@acme/xaendar-forms', './tools/compiler.js'] });
  });

  it('passes the strictEvents of the xaendar.json of the project and of its libraries, and the security of the project, to the xaendar plugin', () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ name: 'ws', strictEvents: false, security: { urls: 'warn' }, libs: { ui: { root: 'libraries/ui', strictEvents: true } } }));
    createPlugins();

    expect(xaendarPlugin).toHaveBeenCalledWith(expect.objectContaining({
      strictEvents: false,
      security: { urls: 'warn' },
      libraries: [expect.objectContaining({ name: 'ui', strictEvents: true })]
    }));
    expect(vi.mocked(xaendarPlugin).mock.calls[0][0]?.libraries?.[0]).not.toHaveProperty('security');
  });

  it('passes the styles of the project resolved against it, and rejects the ones of a library', () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ name: 'app', styles: ['src/styles/base.css'] }));
    createPlugins();

    expect(xaendarPlugin).toHaveBeenCalledWith(expect.objectContaining({ styles: [join(projectDir, 'src/styles/base.css')] }));

    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ name: 'ws', libs: { '@acme/ui': { root: 'libraries/ui', styles: ['a.css'] } } }));
    expect(() => createPlugins()).toThrow('The library @acme/ui declares "styles" in xaendar.json: only the project has styles every component adopts');
  });

  it('adds the plugin of the design tokens when the file lists some, for the libraries of the workspace too', () => {
    const names = (): unknown[] => (createPlugins() as Array<{ name: string }>).map(({ name }) => name);
    expect(names()).not.toContain('xaendar-design-tokens');

    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ name: 'app', tokens: ['src/tokens.css'] }));
    expect(names()).toContain('xaendar-design-tokens');

    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ name: 'app', tokens: ['src/tokens.css'], libs: { '@acme/ui': { root: 'libs/ui' } } }));
    expect(names()).toContain('xaendar-design-tokens');
  });

  it('passes no custom elements nor rendering on the server when xaendar.json declares none or is missing', () => {
    createPlugins();
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ name: 'app' }));
    createPlugins();

    expect(vi.mocked(xaendarPlugin).mock.calls).toStrictEqual([[{ customElements: undefined, compilerExtensions: undefined, strictEvents: undefined, security: undefined, devtools: undefined, styles: undefined, ssr: undefined, libraries: undefined, staticReport: undefined, moduleChecks: undefined }], [{ customElements: undefined, compilerExtensions: undefined, strictEvents: undefined, security: undefined, devtools: undefined, styles: undefined, ssr: undefined, libraries: undefined, staticReport: undefined, moduleChecks: undefined }]]);
  });

  it('passes the libraries of the workspace, their folders resolved against it', () => {
    const libs = {
      '@acme/ui': { root: 'libraries/ui', entries: { './testing': 'src/testing/index.ts' }, ssr: true, customElements: ['sl-*'] },
      other: { root: 'libraries/other', entry: 'lib/index.ts' }
    };
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ name: 'ws', libs }));
    createPlugins();

    expect(xaendarPlugin).toHaveBeenCalledWith({
      libraries: [
        { name: '@acme/ui', root: resolve(projectDir, 'libraries/ui'), entries: { './testing': 'src/testing/index.ts' }, ssr: true, customElements: ['sl-*'] },
        { name: 'other', root: resolve(projectDir, 'libraries/other'), entry: 'lib/index.ts', ssr: false }
      ]
    });
  });

  it('passes the entry of the rendering on the server declared in the xaendar.json, resolved against the project', () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ name: 'app', ssr: { entry: 'src/entry-server' } }));
    createPlugins();

    expect(xaendarPlugin).toHaveBeenCalledWith({ customElements: undefined, ssr: { entry: resolve(projectDir, 'src/entry-server'), staticComponents: false } });
  });

  it('passes the public origin of the site the xaendar.json declares', () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ name: 'app', ssr: { entry: 'src/entry-server', origin: 'https://example.com' } }));
    createPlugins();

    expect(xaendarPlugin).toHaveBeenCalledWith({ customElements: undefined, ssr: { entry: resolve(projectDir, 'src/entry-server'), staticComponents: false, origin: 'https://example.com' } });
  });

  it('tells the xaendar plugin to search the static components only when the xaendar.json asks for it', () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ name: 'app', ssr: { entry: 'src/entry-server', staticComponents: true } }));
    createPlugins();

    expect(xaendarPlugin).toHaveBeenCalledWith({ customElements: undefined, ssr: { entry: resolve(projectDir, 'src/entry-server'), staticComponents: true } });
  });
});

describe('createProjectPlugins()', () => {
  it('gives another tool what compiles the components, in the source language, without what belongs to the pages of the application', () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({
      name: 'app',
      customElements: ['sl-*'],
      tokens: ['src/tokens.css'],
      pwa: true,
      ssr: { entry: 'src/entry-server' },
      i18n: { sourceLocale: 'en', locales: { it: 'locale/messages.it.json' } }
    }));

    expect(createProjectPlugins().flat(2).map(plugin => (plugin as { name: string }).name)).toEqual(['babel', 'xaendar:decorator-helper', 'xaendar:source', 'xaendar', 'xaendar:library-tokens', 'xaendar-design-tokens', 'xaendar:tsconfig-paths']);
    expect(xaendarPlugin).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ customElements: ['sl-*'], ssr: undefined, devtools: undefined, i18n: expect.objectContaining({ locale: 'en' }) }));
  });

  it('gives every language of the mode `runtime` at the same address, the pages of the tool having none of their own', () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ name: 'app', i18n: { mode: 'runtime', sourceLocale: 'en', locales: { it: 'locale/messages.it.json' } } }));

    createProjectPlugins();
    expect(xaendarPlugin).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ i18n: expect.objectContaining({ mode: 'runtime', sourceLocale: 'en', url: 'none' }) }));
  });
});

describe('createProjectDescriber()', () => {
  it('describes the components with the libraries and the compiler extensions of the project', async () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ name: 'app', compilerExtensions: ['@acme/extension'], libs: { '@acme/ui': { root: 'libs/ui' } } }));

    await expect(createProjectDescriber()()).resolves.toEqual({});
    expect(createComponentDescriber).toHaveBeenCalledExactlyOnceWith({ compilerExtensions: ['@acme/extension'], libraries: [expect.objectContaining({ name: '@acme/ui', root: resolve(projectDir, 'libs/ui') })] });
  });
});
