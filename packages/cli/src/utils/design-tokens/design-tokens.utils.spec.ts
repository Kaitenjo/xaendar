import { XaendarPluginError } from '@xaendar/build-tools';
import { DesignTokenProject } from '@xaendar/design-tokens';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { ConfigEnv, Plugin } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { XaendarConfig } from '../../types/xaendar-config.type';
import { createTokenPlugins, findUnloadedLibraryTokens } from './design-tokens.utils';

const MANIFEST = { schemaVersion: 2, name: '@acme/ui', version: '1.0.0', xaendar: '1.0.0', ssr: false, exports: {}, declarations: {}, selectors: [] };
const INSTALLED = {
  'package.json': JSON.stringify({ name: 'app', dependencies: { '@acme/ui': '1.0.0' } }),
  'node_modules/@acme/ui/package.json': JSON.stringify({ name: '@acme/ui', version: '1.0.0', exports: { './tokens.css': './tokens.css' }, xaendar: { manifest: './xaendar-manifest.json' } }),
  'node_modules/@acme/ui/xaendar-manifest.json': JSON.stringify({ ...MANIFEST, tokens: [{ name: '--ui-accent', value: 'red' }, { name: '--ui-gap', value: '4px' }] }),
  'node_modules/@acme/ui/tokens.css': ':root { --ui-accent: red; --ui-gap: 4px }'
};
const LIBS = { '@acme/kit': { root: 'libraries/kit', tokens: ['src/tokens.css'] }, '@acme/plain': { root: 'libraries/plain' } };
const WORKSPACE = {
  'package.json': JSON.stringify({ name: 'ws' }),
  'libraries/kit/src/tokens.css': ':root { --kit-accent: red }',
  'libraries/kit/src/kit.ts': 'import \'@acme/kit\';'
};
let dir: string;

/**
 * Writes files of the project.
 *
 * @param files - Their texts, by path.
 */
function write(files: Record<string, string>): void {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
}

beforeEach(() => {
  dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-cli-tokens-')));
  vi.spyOn(process, 'cwd').mockReturnValue(dir);
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

describe('findUnloadedLibraryTokens()', () => {
  it('finds none in a project whose libraries publish no token', () => {
    write({ ...INSTALLED, 'node_modules/@acme/ui/xaendar-manifest.json': JSON.stringify(MANIFEST) });

    expect(findUnloadedLibraryTokens(undefined, [], dir, 'dist')).toEqual([]);
  });

  it('finds a library installed whose tokens nothing loads, unless the project gives a value to each', () => {
    write({ ...INSTALLED, 'src/tokens.css': ':root { --ui-accent: blue }' });
    expect(findUnloadedLibraryTokens(undefined, ['src/tokens.css'], dir, 'dist')).toEqual(['@acme/ui']);
    expect(findUnloadedLibraryTokens(undefined, ['@acme/ui/tokens.css', 'src/tokens.css'], dir, 'dist')).toEqual([]);

    write({ 'src/tokens.css': ':root { --ui-accent: blue; --ui-gap: 8px }' });
    expect(findUnloadedLibraryTokens(undefined, ['src/tokens.css'], dir, 'dist')).toEqual([]);
  });

  it.each([['src/main.ts', 'import \'@acme/ui/tokens.css\';'], ['src/styles.css', '@import "@acme/ui/tokens.css";']])('takes the tokens %s imports as loaded', (path, text) => {
    write({ ...INSTALLED, [path]: text });

    expect(findUnloadedLibraryTokens(undefined, [], dir, 'dist')).toEqual([]);
  });

  it('finds a library of the workspace the project imports, whose tokens nothing loads', () => {
    write(WORKSPACE);
    expect(findUnloadedLibraryTokens({ libs: LIBS } as XaendarConfig, [], dir, 'dist')).toEqual([]);

    write({ 'src/app.xd.component.html': '@import { Kit } from \'@acme/kit\';' });
    expect(findUnloadedLibraryTokens({ libs: LIBS } as XaendarConfig, [], dir, 'dist')).toEqual(['@acme/kit']);
    expect(findUnloadedLibraryTokens({ libs: LIBS } as XaendarConfig, ['libraries/kit/src/tokens.css'], dir, 'dist')).toEqual([]);

    // Each file is read once, however many the libraries are, and one that cannot be read imports none
    symlinkSync('none.css', join(dir, 'src/broken.css'));
    write({ 'libraries/two/src/tokens.css': ':root { --two: red }', 'src/two.ts': 'import "@acme/two/button";' });
    const readText = vi.spyOn(DesignTokenProject.prototype, 'readText');
    const libs = { ...LIBS, '@acme/two': { root: 'libraries/two', tokens: ['src/tokens.css'] }, '@acme/unused': { root: 'libraries/unused', tokens: ['../two/src/tokens.css'] } };
    expect(findUnloadedLibraryTokens({ libs } as XaendarConfig, [], dir, 'dist')).toEqual(['@acme/kit', '@acme/two']);
    expect(readText.mock.calls.length).toBe(new Set(readText.mock.calls.map(([path]) => path)).size);

    // The missing stylesheet of a library declares nothing: its build reports it
    expect(findUnloadedLibraryTokens({ libs: { '@acme/kit': { root: 'libraries/kit', tokens: ['src/none.css'] } } } as XaendarConfig, [], dir, 'dist')).toEqual([]);
  });

  it.each(['packages-out/kit/tokens.css', 'server-out/entry.css', 'www/assets/a.css'])('takes no copy a build wrote in %s for a value of the project', path => {
    const config = { libs: { '@acme/kit': { ...LIBS['@acme/kit'], outDir: 'packages-out/kit' } }, ssr: { outDir: 'server-out' } };
    write({ ...WORKSPACE, 'src/main.ts': 'import \'@acme/kit\';', [path]: ':root { --kit-accent: red }' });

    expect(findUnloadedLibraryTokens(config as unknown as XaendarConfig, [], dir, 'www')).toEqual(['@acme/kit']);
  });
});

describe('createTokenPlugins()', () => {
  it('adds the plugin of the design tokens when the project lists some', () => {
    write(WORKSPACE);
    expect(createTokenPlugins(undefined).map(({ name }) => name)).toEqual(['xaendar:library-tokens']);
    expect(createTokenPlugins({ tokens: ['src/tokens.css'] } as XaendarConfig).map(({ name }) => name)).toEqual(['xaendar:library-tokens', 'xaendar-design-tokens']);
    expect(createTokenPlugins({ tokens: ['@acme/kit/tokens.css'], libs: LIBS } as XaendarConfig)).toHaveLength(2);
  });

  it('takes no copy in the folder of another build for a value of the tokens', () => {
    write({ ...WORKSPACE, 'src/tokens.css': '', 'src/a.css': 'a { color: var(--app-old) }', 'packages-out/kit/tokens.css': ':root { --app-old: red }' });
    const check = (outDir?: string): string[] => {
      const config = { tokens: ['src/tokens.css'], libs: { '@acme/kit': { ...LIBS['@acme/kit'], outDir } } };
      const { configResolved, transformIndexHtml, buildEnd } = createTokenPlugins(config as unknown as XaendarConfig)[1] as unknown as { configResolved: (config: unknown) => void, transformIndexHtml: { handler: (html: string, context: object) => void }, buildEnd: (this: unknown) => void };
      const warn = vi.fn();
      configResolved({ root: dir, command: 'build', build: { outDir: 'dist' } });
      transformIndexHtml.handler('', {});
      buildEnd.call({ environment: { config: { consumer: 'client' } }, warn });
      return warn.mock.calls.map(([message]) => message);
    };

    expect(check()).toEqual([]);
    expect(check('packages-out/kit')).toEqual([expect.stringContaining('--app-old')]);
  });

  it('refuses a missing stylesheet of a library its pages link by the path the library writes, and leaves one they do not to its build', () => {
    const libs = { '@acme/kit': { root: 'libraries/kit', tokens: ['src/tokens.css', 'src/none.css'] } };
    write(WORKSPACE);

    expect(() => createTokenPlugins({ tokens: ['@acme/kit/tokens.css'], libs } as XaendarConfig)).toThrow(new XaendarPluginError(`Cannot find ${join(dir, 'libraries/kit/src/none.css')}, which the tokens of the library @acme/kit list: write the path of a stylesheet from its folder, as src/tokens.css.`));
    expect(createTokenPlugins({ tokens: ['src/tokens.css'], libs } as XaendarConfig)).toHaveLength(2);
  });

  it('warns about the libraries whose tokens no page loads, but for the specs and the preview', () => {
    write({ ...INSTALLED, 'www/assets/a.css': INSTALLED['node_modules/@acme/ui/tokens.css'] });
    const [{ configResolved, apply }] = createTokenPlugins(undefined) as [Plugin];
    const logger = { warn: vi.fn() };
    (configResolved as (config: unknown) => void)({ logger, root: dir, build: { outDir: 'www' } });

    expect(logger.warn).toHaveBeenCalledExactlyOnceWith('@acme/ui publishes design tokens no page loads: its components read custom properties without a value. Add "@acme/ui/tokens.css" to the tokens of xaendar.json, before your own.');

    // The build of the server would repeat them
    (configResolved as (config: unknown) => void)({ logger, root: dir, build: { outDir: 'www', ssr: 'src/entry-server' } });
    expect(logger.warn).toHaveBeenCalledOnce();

    const applies = apply as (config: object, env: ConfigEnv) => boolean;
    const env: ConfigEnv = { command: 'build', mode: 'production' };
    expect(applies({}, env)).toBe(false);
    vi.stubEnv('VITEST', '');
    expect(applies({}, env)).toBe(true);
    expect(applies({}, { ...env, isPreview: true })).toBe(false);
    vi.unstubAllEnvs();
  });
});
