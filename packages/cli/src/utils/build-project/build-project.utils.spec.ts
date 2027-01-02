import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { build, resolveConfig } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:fs/promises', () => ({
  readdir: vi.fn(),
  mkdir: vi.fn(),
  readFile: vi.fn(),
  rm: vi.fn(),
  writeFile: vi.fn()
}));

vi.mock('vite', () => ({
  build: vi.fn(),
  resolveConfig: vi.fn()
}));

const { PLUGINS, createPlugins } = vi.hoisted(() => {
  const plugins = [{ name: 'babel' }, { name: 'xaendar' }];
  return { PLUGINS: plugins, createPlugins: vi.fn(() => plugins) };
});

vi.mock('../plugins', () => ({
  createPlugins
}));

vi.mock('../i18n-build/i18n-build.utils', async importOriginal => ({
  ...await importOriginal<typeof import('../i18n-build/i18n-build.utils')>(),
  readBuildPlan: vi.fn(),
  removeLocaleManifest: vi.fn(),
  writeLocaleManifest: vi.fn()
}));

vi.mock('../xaendar-config/xaendar-config.utils', async importOriginal => ({
  ...await importOriginal<typeof import('../xaendar-config/xaendar-config.utils')>(),
  readXaendarConfig: vi.fn()
}));

import { join, resolve } from 'node:path';
import { readXaendarConfig } from '../xaendar-config/xaendar-config.utils';
import type { LocaleBuild } from '../../types/locale-build.type';
import type { LocaleBuildPlan } from '../../types/locale-build-plan.type';
import type { RuntimeBuildPlan } from '../../types/runtime-build-plan.type';
import { readBuildPlan, removeLocaleManifest, writeLocaleManifest } from '../i18n-build/i18n-build.utils';
import { buildLocales, buildProject } from './build-project.utils';

/**
 * The `index.html` of the build of the browser.
 */
const TEMPLATE = '<body><!--xd-ssr--></body>';

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(build).mockResolvedValue(undefined as unknown as Awaited<ReturnType<typeof build>>);
  vi.mocked(resolveConfig).mockResolvedValue({ root: resolve('src'), publicDir: resolve('public'), build: { outDir: '../dist/client' } } as Awaited<ReturnType<typeof resolveConfig>>);
  vi.mocked(readFile).mockResolvedValue(Buffer.from(TEMPLATE));
  vi.mocked(readdir).mockRejectedValue(Object.assign(new Error('missing'), { code: 'ENOENT' }));
  createPlugins.mockReturnValue(PLUGINS);
  vi.mocked(readXaendarConfig).mockReturnValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('buildProject()', () => {
  it('runs a vite build with the shared plugins', async () => {
    expect(await buildProject()).toBeUndefined();

    expect(build).toHaveBeenCalledTimes(1);
    expect(build).toHaveBeenCalledWith({ plugins: PLUGINS });
    // Without rendering on the server, no template is copied
    expect(readFile).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });

  it('builds the entry for the server too when the project renders on the server, giving the file Vite wrote', async () => {
    vi.mocked(readXaendarConfig).mockReturnValue({ ssr: { entry: 'src/entry-server' } });
    vi.mocked(build).mockResolvedValueOnce(undefined as unknown as Awaited<ReturnType<typeof build>>).mockResolvedValueOnce({
      output: [{ type: 'asset', fileName: 'a.css' }, { type: 'chunk', isEntry: false, fileName: 'chunk.mjs' }, { type: 'chunk', isEntry: true, fileName: 'entry-server.mjs' }]
    } as unknown as Awaited<ReturnType<typeof build>>);

    expect(await buildProject()).toBe(resolve('dist/server/entry-server.mjs'));
    expect(build).toHaveBeenCalledTimes(2);
    expect(build).toHaveBeenNthCalledWith(1, { plugins: PLUGINS });
    expect(build).toHaveBeenNthCalledWith(2, {
      plugins: PLUGINS,
      build: { ssr: resolve('src/entry-server'), outDir: resolve('dist/server'), emptyOutDir: true, copyPublicDir: false, watch: null }
    });
  });

  it('shares the checks of the modules between its two builds, and not with the next ones', async () => {
    vi.mocked(readXaendarConfig).mockReturnValue({ ssr: { entry: 'src/entry-server' } });
    vi.mocked(build).mockResolvedValue({ output: [] } as unknown as Awaited<ReturnType<typeof build>>);

    await buildProject();
    await buildProject();

    const [browser, server, next] = createPlugins.mock.calls.map(args => (args as unknown[])[3]);
    expect(browser).toBeInstanceOf(Map);
    expect(server).toBe(browser);
    expect(next).not.toBe(browser);
  });

  it('removes the languages a build with i18n wrote, which the server would look for, from a project without it', async () => {
    vi.mocked(readXaendarConfig).mockReturnValue({ ssr: { entry: 'src/entry-server' } });
    vi.mocked(build).mockResolvedValue({ output: [] } as unknown as Awaited<ReturnType<typeof build>>);

    await buildProject(undefined, createLocaleBuild('it'));
    expect(removeLocaleManifest).not.toHaveBeenCalled();

    await buildProject();
    expect(removeLocaleManifest).toHaveBeenCalledExactlyOnceWith(resolve('dist/server'));
  });

  it('moves the index.html of the build of the browser into the build of the server once built, which empties its folder', async () => {
    vi.mocked(readXaendarConfig).mockReturnValue({ ssr: { entry: 'src/entry-server', outDir: 'build/server' } });
    vi.mocked(build).mockResolvedValue({ output: [] } as unknown as Awaited<ReturnType<typeof build>>);

    await buildProject();

    expect(readFile).toHaveBeenCalledWith(resolve('dist/client/index.html'));
    expect(writeFile).toHaveBeenCalledWith(resolve('build/server/index.html'), Buffer.from(TEMPLATE));
    expect(vi.mocked(writeFile).mock.invocationCallOrder[0]).toBeGreaterThan(vi.mocked(build).mock.invocationCallOrder[1]);
    expect(rm).toHaveBeenLastCalledWith(resolve('dist/client/index.html'));
    expect(vi.mocked(rm).mock.invocationCallOrder.at(-1)).toBeGreaterThan(vi.mocked(writeFile).mock.invocationCallOrder[0]);
  });

  it('exits once built when the build of the browser holds no index.html, which the server reads as the template of its pages', async () => {
    vi.mocked(readXaendarConfig).mockReturnValue({ ssr: { entry: 'src/entry-server' } });
    vi.mocked(build).mockResolvedValue({ output: [] } as unknown as Awaited<ReturnType<typeof build>>);
    vi.mocked(readFile).mockRejectedValue(Object.assign(new Error('ENOENT: no such file or directory'), { code: 'ENOENT' }));
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });

    await expect(buildProject()).rejects.toThrow('process.exit called');
    expect(consoleErrorSpy).toHaveBeenCalledWith(`✖  ${resolve('dist/client/index.html')} is missing: the server reads it as the template of its pages.`);
    expect(build).toHaveBeenCalledTimes(2);
    expect(writeFile).not.toHaveBeenCalled();
  });

  it('exits once built when the index.html of the build of the browser holds no outlet, removed with its comments by a minifier', async () => {
    vi.mocked(readXaendarConfig).mockReturnValue({ ssr: { entry: 'src/entry-server' } });
    vi.mocked(build).mockResolvedValue({ output: [] } as unknown as Awaited<ReturnType<typeof build>>);
    vi.mocked(readFile).mockResolvedValue(Buffer.from('<body></body>'));
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });

    await expect(buildProject()).rejects.toThrow('process.exit called');
    expect(consoleErrorSpy).toHaveBeenCalledWith(`✖  ${resolve('dist/client/index.html')} holds no <!--xd-ssr-->: write it where the page renders its root component, and keep the comments of the page if it is minified.`);
    expect(writeFile).not.toHaveBeenCalled();
  });

  it('throws any other failure reading the index.html of the build of the browser', async () => {
    vi.mocked(readXaendarConfig).mockReturnValue({ ssr: { entry: 'src/entry-server' } });
    vi.mocked(build).mockResolvedValue({ output: [] } as unknown as Awaited<ReturnType<typeof build>>);
    const refused = Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' });
    vi.mocked(readFile).mockRejectedValue(refused);

    await expect(buildProject()).rejects.toBe(refused);
    expect(writeFile).not.toHaveBeenCalled();
  });

  it.each(['dist', 'dist/client', '.'])('exits, building nothing, when the folder of the build of the server %s holds the one of the browser', async (outDir) => {
    vi.mocked(readXaendarConfig).mockReturnValue({ ssr: { entry: 'src/entry-server', outDir } });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });

    await expect(buildProject()).rejects.toThrow('process.exit called');
    expect(resolveConfig).toHaveBeenCalledWith({}, 'build', 'production', 'production');
    expect(consoleErrorSpy).toHaveBeenCalledWith(`✖  The folder of the build of the server, ${resolve(outDir)}, holds the one of the browser, ${resolve('dist/client')}, which its build would empty: give ssr.outDir of xaendar.json a folder of its own.`);
    expect(build).not.toHaveBeenCalled();
  });

  it.each([['src', 'src'], ['src/server', 'src/server/entry'], ['public', 'public'], ['src/pages', 'src/pages/home/home.xd.component.ts']])('exits, building nothing, when the folder of the build of the server %s holds the sources of the project', async (outDir, held) => {
    vi.mocked(readdir).mockResolvedValue(['home', 'home/home.xd.component.html', 'home/home.xd.component.ts'] as never);
    vi.mocked(readXaendarConfig).mockReturnValue({ ssr: { entry: outDir === 'src/server' ? held : 'src/entry-server', outDir } });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });

    await expect(buildProject()).rejects.toThrow('process.exit called');
    expect(consoleErrorSpy).toHaveBeenCalledWith(`✖  The folder of the build of the server, ${resolve(outDir)}, holds the sources of the project, ${resolve(held)}, which its build would empty: give ssr.outDir of xaendar.json a folder of its own.`);
    expect(build).not.toHaveBeenCalled();
  });

  it('empties a folder holding a build, and gives the error of one it cannot read', async () => {
    vi.mocked(readXaendarConfig).mockReturnValue({ ssr: { entry: 'src/entry-server' } });
    vi.mocked(build).mockResolvedValue({ output: [] } as unknown as Awaited<ReturnType<typeof build>>);
    vi.mocked(readdir).mockResolvedValueOnce(['entry-server.js', 'index.html'] as never);
    await buildProject();
    expect(build).toHaveBeenCalledTimes(2);

    const refused = Object.assign(new Error('denied'), { code: 'EACCES' });
    vi.mocked(readdir).mockRejectedValueOnce(refused);
    await expect(buildProject()).rejects.toBe(refused);
  });

  it('does not empty a folder outside of the project, which may hold more than the build', async () => {
    vi.mocked(readXaendarConfig).mockReturnValue({ ssr: { entry: 'src/entry-server', outDir: '../dist' } });
    vi.mocked(build).mockResolvedValue({ output: [] } as unknown as Awaited<ReturnType<typeof build>>);

    await buildProject();

    expect(build).toHaveBeenLastCalledWith(expect.objectContaining({ build: expect.objectContaining({ outDir: resolve('../dist'), emptyOutDir: false }) }));
    // The pages prerendered by an older build are gone from the one of the browser
    expect(rm).toHaveBeenNthCalledWith(1, resolve('../dist/prerendered.json'), { force: true });
  });

  it.each(['dist/server', 'dist/client/server', '../dist'])('builds the server into %s, a folder apart from the browser one or inside it', async (outDir) => {
    vi.mocked(readXaendarConfig).mockReturnValue({ ssr: { entry: 'src/entry-server', outDir } });
    vi.mocked(build).mockResolvedValue({ output: [] } as unknown as Awaited<ReturnType<typeof build>>);

    await buildProject();

    expect(build).toHaveBeenCalledTimes(2);
  });

  it('finds the entry of the server among several outputs, none without one', async () => {
    vi.mocked(readXaendarConfig).mockReturnValue({ ssr: { entry: 'src/entry-server' } });
    vi.mocked(build).mockResolvedValueOnce(undefined as unknown as Awaited<ReturnType<typeof build>>).mockResolvedValueOnce([
      { output: [{ type: 'chunk', isEntry: false, fileName: 'chunk.js' }] },
      { output: [{ type: 'chunk', isEntry: true, fileName: 'entry-server.js' }] }
    ] as unknown as Awaited<ReturnType<typeof build>>);
    expect(await buildProject()).toBe(resolve('dist/server/entry-server.js'));

    vi.mocked(build).mockResolvedValueOnce(undefined as unknown as Awaited<ReturnType<typeof build>>).mockResolvedValueOnce({ output: [] } as unknown as Awaited<ReturnType<typeof build>>);
    expect(await buildProject()).toBeUndefined();
  });
});

/**
 * Creates the build of a language of a project rendering on the server.
 *
 * @param locale - The language.
 * @param serverOutDir - The folder of its build of the server, `undefined` for a project not rendering there.
 * @returns The build.
 */
function createLocaleBuild(locale: string, serverOutDir: string | undefined = resolve(`dist/${locale}/server`)): LocaleBuild {
  return { locale, base: `/${locale}/`, outDir: resolve(`dist/${locale}/client`), serverOutDir, i18n: { locale } };
}

describe('buildProject() of a language', () => {
  it('builds the browser into the folder of the language under its base, compiling in it', async () => {
    const locale = createLocaleBuild('it', undefined);

    expect(await buildProject(true, locale)).toBeUndefined();

    expect(createPlugins).toHaveBeenCalledExactlyOnceWith(true, { locale: 'it' }, undefined, new Map());
    expect(build).toHaveBeenCalledExactlyOnceWith({ plugins: PLUGINS, base: '/it/', build: { outDir: resolve('dist/it/client') } });
    expect(resolveConfig).not.toHaveBeenCalled();
  });

  it('builds the server into the folder of the language, and copies the template of its own build of the browser', async () => {
    vi.mocked(readXaendarConfig).mockReturnValue({ ssr: { entry: 'src/entry-server' } });
    vi.mocked(build).mockResolvedValueOnce(undefined as unknown as Awaited<ReturnType<typeof build>>).mockResolvedValueOnce({
      output: [{ type: 'chunk', isEntry: true, fileName: 'entry-server.js' }]
    } as unknown as Awaited<ReturnType<typeof build>>);

    expect(await buildProject(undefined, createLocaleBuild('it'))).toBe(resolve('dist/it/server/entry-server.js'));

    expect(createPlugins).toHaveBeenLastCalledWith(undefined, { locale: 'it' }, undefined, new Map());
    expect(build).toHaveBeenNthCalledWith(2, {
      plugins: PLUGINS,
      base: '/it/',
      build: { ssr: resolve('src/entry-server'), outDir: resolve('dist/it/server'), emptyOutDir: true, copyPublicDir: false, watch: null }
    });
    expect(readFile).toHaveBeenCalledWith(resolve('dist/it/client/index.html'));
    expect(writeFile).toHaveBeenCalledWith(resolve('dist/it/server/index.html'), Buffer.from(TEMPLATE));
  });

  it('refuses a folder of the build of the server holding the one of the browser', async () => {
    vi.mocked(readXaendarConfig).mockReturnValue({ ssr: { entry: 'src/entry-server' } });
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(process, 'exit').mockImplementation((() => { throw new Error('exit'); }) as () => never);

    await expect(buildProject(undefined, { ...createLocaleBuild('it'), serverOutDir: resolve('dist/it') })).rejects.toThrow('exit');

    expect(error).toHaveBeenCalledWith(expect.stringContaining('holds the one of the browser'));
    expect(build).not.toHaveBeenCalled();
  });
});

/**
 * Plans the build holding every language of a project.
 *
 * @param url - Whether the paths tell the language.
 * @returns The plan.
 */
function createRuntimePlan(url: 'prefix' | 'none'): RuntimeBuildPlan {
  return { mode: 'runtime', url, root: resolve('dist'), base: '/', sourceLocale: 'en', locales: ['en', 'it'], clientDir: resolve('dist/client'), i18n: { locale: 'en' } };
}

describe('buildProject() of every language', () => {
  beforeEach(() => {
    vi.mocked(readXaendarConfig).mockReturnValue({ ssr: { entry: 'src/entry-server' } });
    vi.mocked(build).mockResolvedValue({ output: [{ type: 'chunk', isEntry: true, fileName: 'entry-server.js' }] } as unknown as Awaited<ReturnType<typeof build>>);
  });

  it('builds the browser and the server once, with the base and the folders of the project, and moves the template of each language', async () => {
    expect(await buildProject(true, createRuntimePlan('prefix'))).toBe(resolve('dist/server/entry-server.js'));

    expect(createPlugins.mock.calls).toEqual([[true, { locale: 'en' }, undefined, new Map()], [undefined, { locale: 'en' }, undefined, new Map()]]);
    expect(build).toHaveBeenCalledTimes(2);
    expect(build).toHaveBeenNthCalledWith(1, { plugins: PLUGINS });
    expect(build).toHaveBeenNthCalledWith(2, {
      plugins: PLUGINS,
      build: { ssr: resolve('src/entry-server'), outDir: resolve('dist/server'), emptyOutDir: true, copyPublicDir: false, watch: null }
    });
    expect(vi.mocked(writeFile).mock.calls.map(([path]) => path)).toEqual([resolve('dist/server/en/index.html'), resolve('dist/server/it/index.html')]);
    expect(vi.mocked(readFile).mock.calls.map(([path]) => path)).toEqual([resolve('dist/client/en/index.html'), resolve('dist/client/it/index.html')]);
    expect(vi.mocked(rm).mock.calls.map(([path]) => path)).toEqual([resolve('dist/server/prerendered.json'), resolve('dist/client/en/index.html'), resolve('dist/client/it/index.html')]);
    expect(mkdir).toHaveBeenCalledWith(resolve('dist/server/it'), { recursive: true });
  });

  it('moves the one template of the languages sharing their URLs', async () => {
    await buildProject(undefined, createRuntimePlan('none'));

    expect(writeFile).toHaveBeenCalledExactlyOnceWith(resolve('dist/server/index.html'), Buffer.from(TEMPLATE));
  });
});

describe('buildLocales()', () => {
  /**
   * Plans the builds of the languages given.
   *
   * @param locales - The languages.
   * @returns The plan.
   */
  function createPlan(...locales: string[]): LocaleBuildPlan {
    return { root: resolve('dist'), base: '/', sourceLocale: 'en', locales: ['en', 'it'], builds: locales.map(locale => createLocaleBuild(locale, undefined)) };
  }

  it('builds a project without i18n as it always did', async () => {
    vi.mocked(readBuildPlan).mockResolvedValue(undefined);

    await buildLocales(true);

    expect(build).toHaveBeenCalledExactlyOnceWith({ plugins: PLUGINS });
    expect(writeLocaleManifest).not.toHaveBeenCalled();
    expect(removeLocaleManifest).not.toHaveBeenCalled();
  });

  it('builds each language one after the other, reports each, then writes the manifest', async () => {
    const plan = createPlan('en', 'it');
    vi.mocked(readBuildPlan).mockResolvedValue(plan);
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    await buildLocales(false, 'it');

    expect(readBuildPlan).toHaveBeenCalledWith('it');
    expect(build).toHaveBeenCalledTimes(2);
    expect(build).toHaveBeenNthCalledWith(1, expect.objectContaining({ base: '/en/' }));
    expect(build).toHaveBeenNthCalledWith(2, expect.objectContaining({ base: '/it/' }));
    expect(log.mock.calls.map(([message]) => message)).toEqual([
      `●  en: building into ${join('dist/en/client')} (base /en/)`,
      '✔  en built',
      `●  it: building into ${join('dist/it/client')} (base /it/)`,
      '✔  it built'
    ]);
    expect(writeLocaleManifest).toHaveBeenCalledExactlyOnceWith(plan);
  });

  it('builds every language at once in the mode runtime, then writes the manifest', async () => {
    const plan = createRuntimePlan('prefix');
    vi.mocked(readBuildPlan).mockResolvedValue(plan);
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    await buildLocales(true);

    expect(createPlugins).toHaveBeenCalledExactlyOnceWith(true, { locale: 'en' }, undefined, new Map());
    expect(build).toHaveBeenCalledExactlyOnceWith({ plugins: PLUGINS });
    expect(log.mock.calls.map(([message]) => message)).toEqual(['●  en, it: building into dist', '✔  2 languages built']);
    expect(writeLocaleManifest).toHaveBeenCalledExactlyOnceWith(plan);

    vi.mocked(readBuildPlan).mockResolvedValue({ ...plan, root: process.cwd() });
    await buildLocales();
    expect(log).toHaveBeenCalledWith('●  en, it: building into .');
  });

  it('names the current folder when a build goes there', async () => {
    vi.mocked(readBuildPlan).mockResolvedValue({ ...createPlan('en'), builds: [{ ...createLocaleBuild('en', undefined), outDir: process.cwd() }] });
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    await buildLocales();

    expect(log).toHaveBeenCalledWith('●  en: building into . (base /en/)');
  });

  it('stops at the first language failing, writing no manifest', async () => {
    vi.mocked(readBuildPlan).mockResolvedValue(createPlan('en', 'it'));
    vi.mocked(build).mockRejectedValueOnce(new Error('type check failed'));
    vi.spyOn(console, 'log').mockImplementation(() => undefined);

    await expect(buildLocales()).rejects.toThrow('type check failed');

    expect(build).toHaveBeenCalledTimes(1);
    expect(writeLocaleManifest).not.toHaveBeenCalled();
  });
});
