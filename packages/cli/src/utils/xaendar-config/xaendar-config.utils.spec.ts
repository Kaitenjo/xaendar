import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enterApplication, enterProject, findXaendarConfigPath, hasStorybook, isWorkspace, readI18nConfig, readProject, readProjectStyle, readXaendarConfig, resolveSsrPaths } from './xaendar-config.utils';

/**
 * Temporary project directory the configuration is read from.
 */
let projectDir: string;

beforeEach(() => {
  projectDir = mkdtempSync(join(tmpdir(), 'xaendar-config-'));
  vi.spyOn(process, 'cwd').mockReturnValue(projectDir);
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(projectDir, { recursive: true, force: true });
});

describe('readXaendarConfig()', () => {
  it('reads the xaendar.json of the project in the working directory', () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ customElements: ['sl-*'], ssr: { entry: 'src/entry-server' } }));

    expect(readXaendarConfig()).toEqual({ customElements: ['sl-*'], ssr: { entry: 'src/entry-server' } });
  });

  it('reads nothing without a xaendar.json', () => {
    expect(readXaendarConfig()).toBeUndefined();
  });

  it('exits, naming the file, when it is not JSON, or a field holds a value of another type', () => {
    const path = join(projectDir, 'xaendar.json');
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit');
    });
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    writeFileSync(path, '{ "ssr": { "entry": "src/entry-server", } }');

    expect(() => readXaendarConfig()).toThrow('process.exit');
    // The message of JSON.parse, which tells where the file stops being JSON, differs between Node versions
    expect(error.mock.lastCall?.[0]).toContain(`✖  Cannot read ${path}: `);
    expect(error.mock.lastCall?.[0]).toContain('JSON');
    writeFileSync(path, JSON.stringify({ ssr: { entry: 'src/entry-server', prerender: '/about' } }));
    expect(() => readXaendarConfig()).toThrow('process.exit');
    expect(error).toHaveBeenLastCalledWith(`✖  Invalid ssr.prerender in ${path}: expected an array of strings, or true for every route of the table the entry exports.`);
  });

  it('exits, naming the file and the field, when the entry of the server is written with the extension of its module', () => {
    const path = join(projectDir, 'xaendar.json');
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit');
    });
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    writeFileSync(path, JSON.stringify({ ssr: { entry: 'src/entry-server.ts' } }));

    expect(() => readXaendarConfig()).toThrow('process.exit');
    expect(error).toHaveBeenCalledExactlyOnceWith(`✖  Invalid ssr.entry in ${path}: expected the path of a module, without its extension.`);
  });
});

describe('readProject()', () => {
  it('reads the nearest xaendar.json, walking up from a directory of the project', () => {
    const nested = join(projectDir, 'libraries', 'ui', 'src');
    mkdirSync(nested, { recursive: true });
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ libs: { '@acme/ui': { root: 'libraries/ui' } } }));

    expect(readProject(nested)).toEqual({ dir: projectDir, configPath: join(projectDir, 'xaendar.json'), config: { libs: { '@acme/ui': { root: 'libraries/ui' } } } });
    expect(findXaendarConfigPath(nested)).toBe(join(projectDir, 'xaendar.json'));
  });

  it('reads nothing without a xaendar.json up to the root of the file system', () => {
    expect(readProject(projectDir)).toBeUndefined();
  });

  it('exits, naming the file, when a field holds a value of another type', () => {
    const nested = join(projectDir, 'src');
    mkdirSync(nested);
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ libs: { '@acme/ui': 'libraries/ui' } }));
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit');
    });
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(() => readProject(nested)).toThrow('process.exit');
    expect(error).toHaveBeenCalledExactlyOnceWith(`✖  Invalid libs["@acme/ui"] in ${join(projectDir, 'xaendar.json')}: expected an object.`);
  });
});

describe('enterProject()', () => {
  it('moves into the project holding the working directory, such as the workspace of a library', () => {
    const library = join(projectDir, 'libraries', 'ui');
    mkdirSync(library, { recursive: true });
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ libs: { '@acme/ui': { root: 'libraries/ui' } } }));
    vi.mocked(process.cwd).mockReturnValue(library);
    const chdir = vi.spyOn(process, 'chdir').mockImplementation(() => undefined);

    expect(enterProject()).toEqual(expect.objectContaining({ dir: projectDir }));
    expect(chdir).toHaveBeenCalledExactlyOnceWith(projectDir);
  });

  it('stays in the project it is already in, and where it is without a project', () => {
    const chdir = vi.spyOn(process, 'chdir').mockImplementation(() => undefined);

    expect(enterProject()).toBeUndefined();
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ name: 'app' }));
    expect(enterProject()).toEqual(expect.objectContaining({ dir: projectDir }));
    expect(chdir).not.toHaveBeenCalled();
  });
});

describe('enterApplication()', () => {
  it.each(['xaendar.json', 'index.html', 'vite.config.ts', 'vite.config.mjs'])('takes a folder with %s as a project', file => {
    writeFileSync(join(projectDir, file), '{}');
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);

    expect(enterApplication('build')).toEqual(file === 'xaendar.json' ? expect.objectContaining({ dir: projectDir }) : undefined);
    expect(exit).not.toHaveBeenCalled();
  });

  it('exits outside of a project, which Vite would build or serve empty', () => {
    writeFileSync(join(projectDir, 'README.md'), '');
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit');
    });

    expect(() => enterApplication('start')).toThrow('process.exit');
    expect(error).toHaveBeenCalledExactlyOnceWith('✖  No xaendar.json found: run xd start inside a project.');
    expect(process.exit).toHaveBeenCalledExactlyOnceWith(1);
  });
});

describe('hasStorybook()', () => {
  it('tells whether the project holding a folder has a .storybook', () => {
    const project = mkdtempSync(join(tmpdir(), 'xaendar-storybook-'));
    mkdirSync(join(project, 'src'));
    expect(hasStorybook(join(project, 'src'))).toBe(false);
    mkdirSync(join(project, '.storybook'));
    expect(hasStorybook(join(project, 'src'))).toBe(false);
    writeFileSync(join(project, 'xaendar.json'), '{}');
    expect(hasStorybook(join(project, 'src'))).toBe(true);
    rmSync(project, { recursive: true, force: true });
  });
});

describe('isWorkspace()', () => {
  it('tells a project declaring a library in its libs, as a workspace', () => {
    expect(isWorkspace({ libs: { '@acme/ui': { root: 'libraries/ui' } } })).toBe(true);
  });

  it('tells a project without libs, or whose libs declare no library, as no workspace', () => {
    expect(isWorkspace(undefined)).toBe(false);
    expect(isWorkspace({})).toBe(false);
    expect(isWorkspace({ libs: {} })).toBe(false);
  });
});

describe('readProjectStyle()', () => {
  it('reads the style from the nearest xaendar.json, walking up from a directory of the project', () => {
    const nested = join(projectDir, 'src', 'components');
    mkdirSync(nested, { recursive: true });
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ generate: { components: { style: 'less' } } }));

    expect(readProjectStyle(projectDir)).toBe('less');
    expect(readProjectStyle(nested)).toBe('less');
  });

  it('defaults to css when the xaendar.json has no style, or no xaendar.json is found', () => {
    // The temporary directory is outside any project, so no xaendar.json is found walking up from it
    expect(readProjectStyle(projectDir)).toBe('css');
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ name: 'my-app', generate: {} }));
    expect(readProjectStyle(projectDir)).toBe('css');
  });

  it('exits, naming the file and the field, on a style that is no format', () => {
    const path = join(projectDir, 'xaendar.json');
    writeFileSync(path, JSON.stringify({ generate: { components: { style: 'styl' } } }));
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit');
    });
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(() => readProjectStyle(projectDir)).toThrow('process.exit');
    expect(error).toHaveBeenCalledExactlyOnceWith(`✖  Invalid generate.components.style in ${path}: expected one of "css", "scss", "sass", "less".`);
  });
});

describe('resolveSsrPaths()', () => {
  it('resolves the entry and the folder of the build of the server, dist/server by default', () => {
    expect(resolveSsrPaths({ entry: 'src/entry-server' })).toEqual({
      entry: resolve(projectDir, 'src/entry-server'),
      outDir: resolve(projectDir, 'dist/server')
    });
  });

  it('resolves the folder of the build the configuration gives', () => {
    expect(resolveSsrPaths({ entry: 'src\\server\\render', outDir: 'build/ssr' })).toEqual({
      entry: resolve(projectDir, 'src\\server\\render'),
      outDir: resolve(projectDir, 'build/ssr')
    });
  });
});

describe('readI18nConfig()', () => {
  it('reads the section of the project holding a folder, with the tags canonical, the paths absolute and the defaults filled in', () => {
    mkdirSync(join(projectDir, 'src'));
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ i18n: { sourceLocale: 'en-us', locales: { it: 'locale/messages.it.json', 'pt-br': 'locale/pt.json' } } }));

    const config = readI18nConfig(join(projectDir, 'src'));

    expect(config).toEqual({
      dir: projectDir,
      sourceLocale: 'en-US',
      source: join(projectDir, 'locale/messages.en-US.json'),
      locales: { it: [join(projectDir, 'locale/messages.it.json')], 'pt-BR': [join(projectDir, 'locale/pt.json')] },
      missing: 'warning',
      mode: 'build',
      url: 'prefix'
    });
    expect(Object.keys(config!.locales)).toEqual(['it', 'pt-BR']);
  });

  it('keeps the source and the way a missing translation is reported the file gives', () => {
    writeFileSync(join(projectDir, 'xaendar.json'), JSON.stringify({ i18n: { sourceLocale: 'en', source: 'i18n/source.json', missing: 'error' } }));

    expect(readI18nConfig(projectDir)).toEqual({ dir: projectDir, sourceLocale: 'en', source: join(projectDir, 'i18n/source.json'), locales: {}, missing: 'error', mode: 'build', url: 'prefix' });
  });

  it('reads nothing without the section, or without a xaendar.json', () => {
    expect(readI18nConfig(projectDir)).toBeUndefined();
    writeFileSync(join(projectDir, 'xaendar.json'), '{}');
    expect(readI18nConfig(projectDir)).toBeUndefined();
  });
});
