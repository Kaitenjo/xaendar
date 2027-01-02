import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { ResolvedConfig } from 'vite';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';

vi.mock('@xaendar/build-tools', () => ({
  buildLibrary: vi.fn(),
  XaendarPluginError: class extends Error {}
}));

vi.mock('../babel-plugin/babel-plugin.utils', () => ({
  createBabelPlugin: vi.fn(() => ({ name: 'babel' }))
}));

vi.mock('../build-config/build-config.utils', () => ({
  resolveBuildConfig: vi.fn()
}));

vi.mock('../cache-plugin/cache-plugin.utils', () => ({
  createCachePlugin: vi.fn((fromDir: string) => ({ name: 'xaendar:cache', fromDir }))
}));

vi.mock('../../commands/new/structure/structure', () => ({
  readCliVersion: vi.fn(() => '1.2.0')
}));

import { buildLibrary } from '@xaendar/build-tools';
import type { XaendarLibraryConfig } from '../../types/xaendar-library-config.type';
import type { XaendarProject } from '../../types/xaendar-project.type';
import { resolveBuildConfig } from '../build-config/build-config.utils';
import { assertOutDirsApart, buildLibraries } from './build-libraries.utils';

/**
 * Temporary directory holding the workspace.
 */
let dir: string;

beforeEach(() => {
  vi.clearAllMocks();
  dir = mkdtempSync(join(tmpdir(), 'xaendar-build-libraries-'));
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

/**
 * Writes a workspace with the given libraries, each one with its `package.json`.
 *
 * @param libraries - The entry of each library in `libs` and its `package.json`, by the name of its package.
 * @returns The workspace.
 */
function writeWorkspace(libraries: Record<string, [XaendarLibraryConfig, object]>): XaendarProject {
  const libs: Record<string, XaendarLibraryConfig> = {};
  for (const [name, [config, packageJson]] of Object.entries(libraries)) {
    libs[name] = config;
    mkdirSync(join(dir, config.root), { recursive: true });
    writeFileSync(join(dir, config.root, 'package.json'), JSON.stringify(Object.assign({ name }, packageJson)));
  }

  return { dir, configPath: join(dir, 'xaendar.json'), config: { libs } };
}

describe('buildLibraries()', () => {
  it('builds every library in the order of libs, into dist/<folder> unless it sets its outDir', async () => {
    const project = writeWorkspace({
      '@acme/ui': [{ root: 'libraries/ui', ssr: true, customElements: ['sl-*'], wrappers: ['vue'] }, { dependencies: { lit: '^3.0.0' } }],
      charts: [{ root: 'libraries/charts', entry: 'lib/index.ts', entries: { './testing': 'lib/testing.ts' }, outDir: 'out/charts' }, {}]
    });

    await buildLibraries(project);

    expect(vi.mocked(buildLibrary).mock.calls).toEqual([
      [{ name: '@acme/ui', root: resolve(dir, 'libraries/ui'), entry: undefined, outDir: resolve(dir, 'dist/ui'), ssr: true, customElements: ['sl-*'], wrappers: ['vue'], plugins: [{ name: 'babel' }, { name: 'xaendar:cache', fromDir: dir }], xaendarVersion: '1.2.0' }],
      [{ name: 'charts', root: resolve(dir, 'libraries/charts'), entry: 'lib/index.ts', entries: { './testing': 'lib/testing.ts' }, outDir: resolve(dir, 'out/charts'), ssr: false, customElements: undefined, plugins: [{ name: 'babel' }, { name: 'xaendar:cache', fromDir: dir }], xaendarVersion: '1.2.0' }]
    ]);
    expect(console.log).toHaveBeenCalledWith(`✔  @acme/ui → ${resolve(dir, 'dist/ui')}`);
    expect(console.log).toHaveBeenCalledWith(`✔  charts → ${resolve(dir, 'out/charts')}`);
  });

  it('gives a library its design tokens, and checks every one against the ones of the workspace', async () => {
    const project = writeWorkspace({
      '@acme/ui': [{ root: 'libraries/ui', tokens: ['src/tokens.css'] }, {}],
      charts: [{ root: 'libraries/charts' }, {}]
    });
    mkdirSync(join(dir, 'libraries/ui/src'));
    writeFileSync(join(dir, 'libraries/ui/src/tokens.css'), '');
    await buildLibraries(project);

    expect(vi.mocked(buildLibrary).mock.calls.map(([{ tokens, plugins }]) => [tokens, plugins!.map(plugin => (plugin as { name: string }).name)])).toEqual([
      [['src/tokens.css'], ['babel', 'xaendar:cache', 'xaendar-design-tokens']],
      [undefined, ['babel', 'xaendar:cache', 'xaendar-design-tokens']]
    ]);
  });

  it('takes no copy in the folder of another library built for a value of the tokens', async () => {
    const project = writeWorkspace({
      '@acme/ui': [{ root: 'libraries/ui', outDir: 'packages-out/ui', tokens: ['tokens.css'] }, {}]
    });
    mkdirSync(join(dir, 'packages-out/ui'), { recursive: true });
    writeFileSync(join(dir, 'packages-out/ui/tokens.css'), ':root { --ui-old: red }');
    writeFileSync(join(dir, 'libraries/ui/tokens.css'), '');
    writeFileSync(join(dir, 'libraries/ui/a.css'), 'a { color: var(--ui-old) }');
    await buildLibraries(project);
    const { configResolved, buildEnd } = vi.mocked(buildLibrary).mock.calls[0][0].plugins!.at(-1) as unknown as { configResolved: (config: unknown) => void, buildEnd: (this: unknown) => void };
    const warn = vi.fn();
    configResolved({ root: join(dir, 'libraries/ui'), command: 'build', build: { lib: {}, outDir: 'dist' } });
    buildEnd.call({ environment: { config: { consumer: 'client' } }, warn });

    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('--ui-old'));
  });

  it('refuses a missing stylesheet of the tokens of any library before building one', async () => {
    const project = writeWorkspace({
      charts: [{ root: 'libraries/charts' }, {}],
      '@acme/ui': [{ root: 'libraries/ui', tokens: ['src/none.css'] }, {}]
    });

    await expect(buildLibraries(project)).rejects.toThrow(`Cannot find ${resolve(dir, 'libraries/ui/src/none.css')}, which the tokens of the library @acme/ui list`);
    expect(buildLibrary).not.toHaveBeenCalled();
  });

  it('gives every library the compiler extensions the workspace lists', async () => {
    const project = writeWorkspace({
      '@acme/ui': [{ root: 'libraries/ui' }, {}],
      charts: [{ root: 'libraries/charts' }, {}]
    });
    project.config.compilerExtensions = ['@acme/xaendar-forms'];

    await buildLibraries(project);

    expect(vi.mocked(buildLibrary).mock.calls.map(([options]) => options.compilerExtensions)).toEqual([['@acme/xaendar-forms'], ['@acme/xaendar-forms']]);
  });

  it('builds a library with its strictEvents, the one of the workspace when it declares none', async () => {
    const project = writeWorkspace({
      '@acme/ui': [{ root: 'libraries/ui' }, {}],
      charts: [{ root: 'libraries/charts', strictEvents: true }, {}]
    });

    await buildLibraries({ ...project, config: { ...project.config, strictEvents: false } });

    expect(vi.mocked(buildLibrary).mock.calls.map(([options]) => options.strictEvents)).toEqual([false, true]);
  });

  it('builds a library without the security of the workspace, which the project using it sets', async () => {
    const project = writeWorkspace({ '@acme/ui': [{ root: 'libraries/ui' }, {}] });

    await buildLibraries({ ...project, config: { ...project.config, security: { urls: 'remove', rejectUnsafeBindings: false } } });

    expect(vi.mocked(buildLibrary).mock.calls[0][0]).not.toHaveProperty('security');
  });

  it('builds a library without the styles of the project, and rejects a library declaring its own', async () => {
    const project = writeWorkspace({ '@acme/ui': [{ root: 'libraries/ui' }, {}] });
    await buildLibraries({ ...project, config: { ...project.config, styles: ['src/base.css'] } });
    expect(vi.mocked(buildLibrary).mock.calls[0][0]).not.toHaveProperty('styles');

    const styled = writeWorkspace({ '@acme/ui': [{ root: 'libraries/ui', styles: ['a.css'] } as XaendarLibraryConfig, {}] });
    // The name of the errors a command prints without a stack
    await expect(buildLibraries(styled)).rejects.toMatchObject({ name: 'XaendarPluginError', message: expect.stringContaining('The library @acme/ui declares "styles" in xaendar.json') });
  });

  it('builds only the library named, by the name of its folder', async () => {
    const project = writeWorkspace({
      '@acme/ui': [{ root: 'libraries/ui' }, {}],
      charts: [{ root: 'libraries/charts' }, { dependencies: { '@acme/ui': '^1.0.0' } }]
    });

    await buildLibraries(project, 'ui');

    expect(buildLibrary).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: '@acme/ui', outDir: resolve(dir, 'dist/ui') }));
  });

  it('builds the library named by its package before the one whose folder has the name', async () => {
    const project = writeWorkspace({
      '@acme/ui': [{ root: 'libraries/ui' }, {}],
      ui: [{ root: 'libraries/ui-legacy' }, {}]
    });

    await buildLibraries(project);
    await buildLibraries(project, 'ui');

    expect(vi.mocked(buildLibrary).mock.calls.map(([{ name, root }]) => [name, root])).toEqual([
      ['@acme/ui', resolve(dir, 'libraries/ui')],
      ['ui', resolve(dir, 'libraries/ui-legacy')],
      ['ui', resolve(dir, 'libraries/ui-legacy')]
    ]);
  });

  it('builds a library after the libraries of the workspace it depends on, which it reads from their builds', async () => {
    const project = writeWorkspace({
      dashboard: [{ root: 'libraries/dashboard' }, { dependencies: { charts: '^1.0.0', '@acme/ui': '^1.0.0' } }],
      charts: [{ root: 'libraries/charts', outDir: 'out/charts' }, { peerDependencies: { '@acme/ui': '^1.0.0' } }],
      '@acme/ui': [{ root: 'libraries/ui' }, {}],
      tools: [{ root: 'libraries/tools' }, {}]
    });

    await buildLibraries(project);

    expect(vi.mocked(buildLibrary).mock.calls.map(([options]) => [options.name, options.dependencies])).toEqual([
      ['@acme/ui', undefined],
      ['charts', { '@acme/ui': resolve(dir, 'dist/ui') }],
      ['dashboard', { '@acme/ui': resolve(dir, 'dist/ui'), charts: resolve(dir, 'out/charts') }],
      ['tools', undefined]
    ]);
  });

  it('reads a dependency by its own name: a library named like a member of every object is no dependency of the others', async () => {
    const project = writeWorkspace({
      '@acme/ui': [{ root: 'libraries/ui' }, { dependencies: { lit: '^3.0.0' }, peerDependencies: {} }],
      // Cast: TypeScript reads the type of a property named so from `Object`
      constructor: [{ root: 'libraries/constructor' }, { dependencies: { '@acme/ui': '^1.0.0' } }] as [XaendarLibraryConfig, object]
    });

    await buildLibraries(project);

    // Read as a member, `constructor` was a dependency of `@acme/ui` too: each one depending on the other
    expect(vi.mocked(buildLibrary).mock.calls.map(([options]) => [options.name, options.dependencies])).toEqual([
      ['@acme/ui', undefined],
      ['constructor', { '@acme/ui': resolve(dir, 'dist/ui') }]
    ]);
  });

  it('builds the libraries of the workspace the library named depends on first', async () => {
    const project = writeWorkspace({
      '@acme/ui': [{ root: 'libraries/ui' }, {}],
      charts: [{ root: 'libraries/charts' }, { peerDependencies: { '@acme/ui': '^1.0.0' } }],
      tools: [{ root: 'libraries/tools' }, {}]
    });

    await buildLibraries(project, 'charts');

    expect(vi.mocked(buildLibrary).mock.calls.map(([options]) => options.name)).toEqual(['@acme/ui', 'charts']);
  });

  it('exits before building, naming the file, when the package.json of a library is not JSON', async () => {
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit');
    });
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const project = writeWorkspace({ '@acme/ui': [{ root: 'libraries/ui' }, {}] });
    const path = join(dir, 'libraries/ui/package.json');
    writeFileSync(path, '{ "name": ');

    await expect(buildLibraries(project)).rejects.toThrow('process.exit');
    expect(error).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(`✖  Cannot read ${path}: `));
    expect(buildLibrary).not.toHaveBeenCalled();
  });

  it('exits before building when a library depends on itself through the libraries it depends on', async () => {
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit');
    });
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const project = writeWorkspace({
      '@acme/ui': [{ root: 'libraries/ui' }, { dependencies: { charts: '^1.0.0' } }],
      charts: [{ root: 'libraries/charts' }, { peerDependencies: { '@acme/ui': '^1.0.0' } }]
    });

    await expect(buildLibraries(project)).rejects.toThrow('process.exit');
    expect(error).toHaveBeenCalledWith('✖  @acme/ui depends on itself, through the libraries of the workspace it depends on: a library is built after the ones it depends on.');
    expect(buildLibrary).not.toHaveBeenCalled();
  });
});

describe('assertOutDirsApart()', () => {
  /**
   * What is printed as the error, with the command exiting.
   */
  let error: MockInstance;

  beforeEach(() => {
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit');
    });
    vi.spyOn(process, 'cwd').mockReturnValue(dir);
    error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.mocked(resolveBuildConfig).mockResolvedValue({ root: join(dir, 'src'), build: { outDir: '../dist' } } as ResolvedConfig);
  });

  it('accepts libraries built into folders of their own, inside the one of the application too, which is built first', async () => {
    const project = writeWorkspace({ charts: [{ root: 'libraries/charts' }, {}], '@acme/ui': [{ root: 'libraries/ui/', outDir: 'out/ui' }, {}] });

    await assertOutDirsApart(project, true);
    await assertOutDirsApart(project, false);

    expect(resolveBuildConfig).toHaveBeenCalledOnce();
    expect(error).not.toHaveBeenCalled();
  });

  it.each([
    ['the folder of another library', 'dist/charts', 'charts, {dir}/dist/charts, is the one of @acme/ui too'],
    ['a folder holding the one of another library', 'dist', '@acme/ui, {dir}/dist, holds the one of charts, {dir}/dist/charts']
  ])('exits when a library is built into %s', async (_, outDir, message) => {
    const project = writeWorkspace({ charts: [{ root: 'libraries/charts' }, {}], '@acme/ui': [{ root: 'libraries/ui', outDir }, {}] });

    await expect(assertOutDirsApart(project, false)).rejects.toThrow('process.exit');

    expect(error).toHaveBeenCalledExactlyOnceWith(`✖  The folder of the build of ${message.replaceAll(/\{dir\}([\w/]+)/g, (_match, path: string) => join(dir, path))}, which its build would empty: give each library an outDir of its own in the libs of xaendar.json.`);
  });

  it('exits when a library is built into the folder of the application or of its server, or one holding it, only when the application is built too', async () => {
    const project = writeWorkspace({ '@acme/ui': [{ root: 'libraries/ui', outDir: 'dist' }, {}] });
    await assertOutDirsApart(project, false);

    await expect(assertOutDirsApart(project, true)).rejects.toThrow('process.exit');
    expect(error).toHaveBeenLastCalledWith(expect.stringContaining(`@acme/ui, ${join(dir, 'dist')}, is the one of the application too, which`));

    vi.mocked(resolveBuildConfig).mockResolvedValue({ root: join(dir, 'src'), build: { outDir: '../public' } } as ResolvedConfig);
    project.config.ssr = { entry: 'src/entry-server' };
    await expect(assertOutDirsApart(project, true)).rejects.toThrow('process.exit');
    expect(error).toHaveBeenLastCalledWith(expect.stringContaining(`@acme/ui, ${join(dir, 'dist')}, holds the one of the server of the application, ${join(dir, 'dist', 'server')}, which`));
  });
});
