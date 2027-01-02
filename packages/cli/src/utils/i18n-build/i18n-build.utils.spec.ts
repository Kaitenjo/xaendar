import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { XaendarPluginError } from '@xaendar/build-tools';
import { resolveConfig } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { I18nConfig } from '../../types/i18n-config.type';
import type { LocaleBuildPlan } from '../../types/locale-build-plan.type';
import { I18nCommandError } from '../i18n-tools/i18n-tools.utils';
import {
  findBuildRoot,
  LOCALE_MANIFEST,
  planLocaleBuilds,
  planRuntimeBuild,
  readBuildPlan,
  readLocaleOptions,
  runI18nBuild,
  selectLocales,
  toBasePathname,
  toLocaleBase,
  toLocaleOptions,
  removeLocaleManifest,
  toRuntimeOptions,
  writeLocaleManifest
} from './i18n-build.utils';

vi.mock('vite', () => ({ resolveConfig: vi.fn() }));

/**
 * Temporary project the functions read.
 */
let projectDir: string;

/**
 * Writes the `xaendar.json` of the project, its catalogs, and points the working directory at the project.
 *
 * @param config - Its content.
 */
function configure(config: object): void {
  writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify(config));
  mkdirSync(join(projectDir, 'locale'), { recursive: true });
  writeFileSync(join(projectDir, 'locale', 'messages.it.json'), '{ "title": "Ciao" }');
}

/**
 * The `i18n` section of the config the functions are given: English, translated into Italian and French.
 *
 * @param extra - What it adds.
 * @returns The configuration, with the paths below the project.
 */
function createConfig(extra: Partial<I18nConfig> = {}): I18nConfig {
  return {
    dir: projectDir,
    sourceLocale: 'en',
    source: join(projectDir, 'locale/messages.en.json'),
    locales: { it: [join(projectDir, 'locale/messages.it.json')], fr: [join(projectDir, 'locale/messages.fr.json')] },
    missing: 'warning',
    mode: 'build',
    url: 'prefix',
    ...extra
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  projectDir = mkdtempSync(join(tmpdir(), 'xaendar-i18n-build-'));
  vi.spyOn(process, 'cwd').mockReturnValue(projectDir);
});

afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = undefined;
  rmSync(projectDir, { recursive: true, force: true });
});

describe('toBasePathname()', () => {
  it('gives a path as it is and the path of a URL', () => {
    expect(toBasePathname('/app/')).toBe('/app/');
    expect(toBasePathname('https://cdn.example.com/app/')).toBe('/app/');
  });
});

describe('findBuildRoot()', () => {
  it('takes the folder the builds of the browser and of the server share', () => {
    expect(findBuildRoot(join(projectDir, 'dist/client'), join(projectDir, 'dist/server'), projectDir)).toBe(join(projectDir, 'dist'));
  });

  it('takes the folder of the build of the browser without a server', () => {
    expect(findBuildRoot(join(projectDir, 'dist'), undefined, projectDir)).toBe(join(projectDir, 'dist'));
  });

  it('takes the folder of the browser when it holds the one of the server', () => {
    expect(findBuildRoot(join(projectDir, 'dist'), join(projectDir, 'dist/server'), projectDir)).toBe(join(projectDir, 'dist'));
  });

  it('refuses a build that is the project, without a server', () => {
    expect(() => findBuildRoot(projectDir, undefined, projectDir)).toThrow(/is the project or outside of it/);
  });

  it('refuses a build outside of the project', () => {
    expect(() => findBuildRoot(join(projectDir, '..', 'dist'), undefined, projectDir)).toThrow(/is the project or outside of it/);
  });

  it('refuses builds that share nothing of the project', () => {
    expect(() => findBuildRoot(join(projectDir, 'a/client'), join(projectDir, 'b/server'), projectDir)).toThrow(/share no folder of the project/);
    expect(() => findBuildRoot(join(projectDir, 'client'), join(projectDir, '..', 'server'), projectDir)).toThrow(/share no folder of the project/);
  });

  it('stops at the root of the file system', () => {
    expect(() => findBuildRoot(sep + 'dist', sep + 'other', projectDir)).toThrow(/share no folder of the project/);
  });
});

describe('toLocaleBase()', () => {
  it('appends the locale to a path or a URL', () => {
    expect(toLocaleBase('/', 'it')).toBe('/it/');
    expect(toLocaleBase('/app/', 'it')).toBe('/app/it/');
    expect(toLocaleBase('/app', 'it')).toBe('/app/it/');
    expect(toLocaleBase('https://cdn.example.com/', 'it')).toBe('https://cdn.example.com/it/');
  });

  it('refuses a relative base', () => {
    expect(() => toLocaleBase('./', 'it')).toThrow(/is relative/);
    expect(() => toLocaleBase('', 'it')).toThrow(I18nCommandError);
  });
});

describe('toLocaleOptions()', () => {
  it('gives the source locale no catalog', () => {
    expect(toLocaleOptions(createConfig({ missing: 'error' }), 'en')).toEqual({ locale: 'en', missing: 'error' });
  });

  it('reads the catalog of another locale, empty when its file is missing', () => {
    configure({ i18n: {} });

    expect(toLocaleOptions(createConfig(), 'it')).toEqual({ locale: 'it', catalog: { title: 'Ciao' }, missing: 'warning' });
    expect(toLocaleOptions(createConfig(), 'fr')).toEqual({ locale: 'fr', catalog: {}, missing: 'warning' });
  });
});

describe('selectLocales()', () => {
  it('gives every locale, the source one first', () => {
    expect(selectLocales(createConfig(), undefined)).toEqual(['en', 'it', 'fr']);
  });

  it('gives the locale asked for, canonical', () => {
    expect(selectLocales(createConfig(), 'IT')).toEqual(['it']);
    expect(selectLocales(createConfig(), 'en')).toEqual(['en']);
  });

  it('refuses a locale of no language of the project, or no tag', () => {
    expect(() => selectLocales(createConfig(), 'de')).toThrow('--locale de: de is not a language of the project, whose xaendar.json builds en, it, fr.');
    expect(() => selectLocales(createConfig(), 'not a tag')).toThrow(I18nCommandError);
  });
});

describe('planLocaleBuilds()', () => {
  it('plans a build per locale with the layout of dist below its folder', () => {
    configure({ i18n: {} });

    const plan = planLocaleBuilds(createConfig(), { base: '/', clientDir: join(projectDir, 'dist/client'), serverDir: join(projectDir, 'dist/server') });

    expect(plan.root).toBe(join(projectDir, 'dist'));
    expect(plan.sourceLocale).toBe('en');
    expect(plan.locales).toEqual(['en', 'it', 'fr']);
    expect(plan.builds.map(({ locale, base, outDir, serverOutDir }) => [locale, base, outDir, serverOutDir])).toEqual([
      ['en', '/en/', join(projectDir, 'dist/en/client'), join(projectDir, 'dist/en/server')],
      ['it', '/it/', join(projectDir, 'dist/it/client'), join(projectDir, 'dist/it/server')],
      ['fr', '/fr/', join(projectDir, 'dist/fr/client'), join(projectDir, 'dist/fr/server')]
    ]);
    expect(plan.builds[1].i18n).toEqual({ locale: 'it', catalog: { title: 'Ciao' }, missing: 'warning' });
  });

  it('plans the build of the browser alone in a project not rendering on the server, below the base of the project', () => {
    configure({ i18n: {} });

    const plan = planLocaleBuilds(createConfig(), { base: '/app/', clientDir: join(projectDir, 'dist') }, 'it');

    expect(plan.locales).toEqual(['en', 'it', 'fr']);
    expect(plan.builds).toHaveLength(1);
    expect(plan.builds[0]).toMatchObject({ locale: 'it', base: '/app/it/', outDir: join(projectDir, 'dist/it'), serverOutDir: undefined });
  });
});

describe('toRuntimeOptions()', () => {
  it('gives every language with its files, reading the catalogs each time they are asked for', async () => {
    configure({ name: 'app' });
    const it = join(projectDir, 'locale/messages.it.json');
    const options = toRuntimeOptions(createConfig({ mode: 'runtime', url: 'none', missing: 'error', locales: { it: [it] } }));

    expect(options).toEqual({ mode: 'runtime', sourceLocale: 'en', catalogs: expect.any(Function), files: { it: [it] }, url: 'none', missing: 'error' });
    const { catalogs } = options as { catalogs: () => unknown };
    expect(catalogs()).toEqual({ it: { title: 'Ciao' } });

    writeFileSync(it, '{ "title": "Salve" }');
    expect(catalogs()).toEqual({ it: { title: 'Salve' } });

    writeFileSync(it, '{');
    expect(() => catalogs()).toThrow(/^Cannot read locale\/messages\.it\.json/);
  });

  it('gives a language with several files each text of the first one that has it', () => {
    configure({ name: 'app' });
    const it = join(projectDir, 'locale/messages.it.json');
    const swiss = join(projectDir, 'locale/messages.it-CH.json');
    writeFileSync(it, '{ "title": "Ciao", "bye": "Addio", "empty": "" }');
    writeFileSync(swiss, '{ "title": "Salve", "bye": "", "own": "Natel" }');
    const { catalogs } = toRuntimeOptions(createConfig({ mode: 'runtime', locales: { 'it-CH': [swiss, it] } })) as { catalogs: () => unknown };

    expect(catalogs()).toEqual({ 'it-CH': { title: 'Salve', bye: 'Addio', own: 'Natel', empty: '' } });
  });
});

describe('planRuntimeBuild()', () => {
  it('plans a single build, with the base and the folders of the project', () => {
    const paths = { base: '/app/', clientDir: join(projectDir, 'dist/client'), serverDir: join(projectDir, 'dist/server') };

    expect(planRuntimeBuild(createConfig({ mode: 'runtime' }), paths)).toEqual({
      ...paths,
      mode: 'runtime',
      root: join(projectDir, 'dist'),
      sourceLocale: 'en',
      locales: ['en', 'it', 'fr'],
      url: 'prefix',
      i18n: expect.objectContaining({ mode: 'runtime', url: 'prefix' })
    });
  });

  it('refuses a relative base when the languages are below it, and only then', () => {
    const paths = { base: './', clientDir: join(projectDir, 'dist') };

    expect(() => planRuntimeBuild(createConfig({ mode: 'runtime' }), paths)).toThrow(I18nCommandError);
    expect(planRuntimeBuild(createConfig({ mode: 'runtime', url: 'none' }), paths)).toMatchObject({ base: './', root: join(projectDir, 'dist'), serverDir: undefined });
  });
});

describe('readBuildPlan()', () => {
  it('plans one build in the mode runtime, and refuses a language asked for before reading the Vite config', async () => {
    configure({ name: 'app', i18n: { mode: 'runtime', sourceLocale: 'en', locales: { it: 'locale/messages.it.json' } } });
    vi.mocked(resolveConfig).mockResolvedValue({ root: join(projectDir, 'src'), base: '/', build: { outDir: '../dist' } } as unknown as Awaited<ReturnType<typeof resolveConfig>>);

    await expect(readBuildPlan('it')).rejects.toThrow('--locale it: the project speaks every language in one build ("mode": "runtime" in the i18n section of xaendar.json): run the command without --locale.');
    expect(resolveConfig).not.toHaveBeenCalled();
    await expect(readBuildPlan()).resolves.toMatchObject({ mode: 'runtime', clientDir: join(projectDir, 'dist'), locales: ['en', 'it'] });
  });

  it('reads nothing of a project without i18n', async () => {
    configure({ name: 'app' });

    await expect(readBuildPlan()).resolves.toBeUndefined();
    expect(resolveConfig).not.toHaveBeenCalled();
  });

  it('refuses a locale given to a project without i18n', async () => {
    configure({ name: 'app' });

    await expect(readBuildPlan('it')).rejects.toThrow(/--locale it: xaendar.json has no i18n section/);
  });

  it('plans from the Vite config and the ssr section', async () => {
    configure({ name: 'app', ssr: { entry: 'src/entry-server' }, i18n: { sourceLocale: 'en', locales: { it: 'locale/messages.it.json' } } });
    vi.mocked(resolveConfig).mockResolvedValue({ root: join(projectDir, 'src'), base: '/', build: { outDir: '../dist/client' } } as unknown as Awaited<ReturnType<typeof resolveConfig>>);

    const plan = await readBuildPlan('it') as LocaleBuildPlan;

    expect(resolveConfig).toHaveBeenCalledWith({}, 'build', 'production', 'production');
    expect(plan.builds.map(build => [build.outDir, build.serverOutDir])).toEqual([[join(projectDir, 'dist/it/client'), join(projectDir, 'dist/it/server')]]);
  });

  it('plans a project that does not render on the server', async () => {
    configure({ name: 'app', i18n: { sourceLocale: 'en', locales: { it: 'locale/messages.it.json' } } });
    vi.mocked(resolveConfig).mockResolvedValue({ root: join(projectDir, 'src'), base: '/', build: { outDir: '../dist' } } as unknown as Awaited<ReturnType<typeof resolveConfig>>);

    const plan = await readBuildPlan() as LocaleBuildPlan;

    expect(plan.builds.map(build => [build.locale, build.outDir, build.serverOutDir])).toEqual([
      ['en', join(projectDir, 'dist/en'), undefined],
      ['it', join(projectDir, 'dist/it'), undefined]
    ]);
  });
});

describe('readLocaleOptions()', () => {
  it('reads nothing of a project without i18n', () => {
    configure({ name: 'app' });

    expect(readLocaleOptions()).toBeUndefined();
  });

  it('refuses a locale given to a project without i18n', () => {
    configure({ name: 'app' });

    expect(() => readLocaleOptions('it')).toThrow(/--locale it: xaendar.json has no i18n section/);
  });

  it('reads the source locale by default, and the one asked for with its catalog', () => {
    configure({ name: 'app', i18n: { sourceLocale: 'en', locales: { it: 'locale/messages.it.json' } } });

    expect(readLocaleOptions()).toEqual({ locale: 'en', missing: 'warning' });
    const options = readLocaleOptions('it') as { readonly catalog: () => unknown };
    expect(options).toEqual({ locale: 'it', catalog: expect.any(Function), files: [expect.stringContaining('locale/messages.it.json')], missing: 'warning' });
    expect(options.catalog()).toEqual({ title: 'Ciao' });
    expect(() => readLocaleOptions('de')).toThrow(/is not a language of the project/);
  });

  it('shows the source language written to try the interface with --pseudo, reading no catalog', () => {
    const i18n = { sourceLocale: 'en', locales: { it: 'locale/broken.json' } };
    configure({ name: 'app', i18n });
    writeFileSync(join(projectDir, 'locale/broken.json'), '{');

    expect(readLocaleOptions(undefined, true)).toEqual({ locale: 'en', pseudo: true });
    expect(() => readLocaleOptions('it', true)).toThrow(/^--locale it: --pseudo shows the messages of the source language/);

    configure({ name: 'app', i18n: { ...i18n, mode: 'runtime', url: 'none' } });
    expect(readLocaleOptions(undefined, true)).toEqual({ mode: 'runtime', sourceLocale: 'en', catalogs: { it: {} }, url: 'none', pseudo: true });

    configure({ name: 'app' });
    expect(() => readLocaleOptions(undefined, true)).toThrow(/^--pseudo: xaendar.json has no i18n section/);
  });

  it('gives every language in the mode runtime, refusing one asked for', () => {
    configure({ name: 'app', i18n: { mode: 'runtime', sourceLocale: 'en', locales: { it: 'locale/messages.it.json' } } });

    expect(readLocaleOptions()).toMatchObject({ mode: 'runtime', sourceLocale: 'en', url: 'prefix' });
    expect(() => readLocaleOptions('it')).toThrow(/run the command without --locale/);
  });
});

describe('writeLocaleManifest()', () => {
  it('writes the languages and the path they are served below at the root of the builds', async () => {
    await writeLocaleManifest({ root: projectDir, base: 'https://cdn.example.com/app/', sourceLocale: 'en', locales: ['en', 'it'], builds: [] });

    expect(JSON.parse(readFileSync(join(projectDir, LOCALE_MANIFEST), 'utf-8'))).toEqual({ sourceLocale: 'en', locales: ['en', 'it'], base: '/app/' });
  });

  it('adds the mode and what the URLs tell for one build holding every language', async () => {
    await writeLocaleManifest({ mode: 'runtime', url: 'none', root: projectDir, base: '/', sourceLocale: 'en', locales: ['en', 'it'], clientDir: projectDir, i18n: { locale: 'en' } });

    expect(JSON.parse(readFileSync(join(projectDir, LOCALE_MANIFEST), 'utf-8'))).toEqual({ sourceLocale: 'en', locales: ['en', 'it'], base: '/', mode: 'runtime', url: 'none' });
  });
});

describe('removeLocaleManifest()', () => {
  it('removes the languages written next to the build of the server, if any', async () => {
    await writeLocaleManifest({ root: projectDir, base: '/', sourceLocale: 'en', locales: ['en', 'it'], builds: [] });

    await removeLocaleManifest(join(projectDir, 'server'));
    await removeLocaleManifest(join(projectDir, 'server'));

    expect(existsSync(join(projectDir, LOCALE_MANIFEST))).toBe(false);
  });

  it('leaves a file of the project with the same name', async () => {
    writeFileSync(join(projectDir, LOCALE_MANIFEST), '{ "locales": ["en", "it"], "defaultLocale": "en" }');

    await removeLocaleManifest(join(projectDir, 'server'));

    expect(existsSync(join(projectDir, LOCALE_MANIFEST))).toBe(true);
  });
});

describe('runI18nBuild()', () => {
  it('runs the command', async () => {
    const run = vi.fn(async () => undefined);

    expect(await runI18nBuild(run)).toBe(true);

    expect(run).toHaveBeenCalledOnce();
    expect(process.exitCode).toBeUndefined();
  });

  it.each([I18nCommandError, XaendarPluginError])('prints what the user can fix and sets the exit code (%o)', async Failure => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(await runI18nBuild(async () => {
      throw new Failure('no catalog');
    })).toBe(false);

    expect(error).toHaveBeenCalledWith('✖  no catalog');
    expect(process.exitCode).toBe(1);
  });

  it('rethrows any other error', async () => {
    await expect(runI18nBuild(async () => {
      throw new Error('boom');
    })).rejects.toThrow('boom');
  });
});
