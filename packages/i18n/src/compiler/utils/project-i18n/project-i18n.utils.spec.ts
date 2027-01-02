import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { readProjectI18n } from './project-i18n.utils';

const root = mkdtempSync(join(tmpdir(), 'xd-project-i18n-'));
let count = 0;

/**
 * Writes a project whose `xaendar.json` is the text given, with a template in a folder of it, and reads it as its template does.
 */
const read = (config: unknown) => {
  const dir = join(root, String(count++));
  mkdirSync(join(dir, 'src', 'home'), { recursive: true });
  writeFileSync(join(dir, 'xaendar.json'), typeof config === 'string' ? config : JSON.stringify(config));
  return { dir, project: readProjectI18n(join(dir, 'src', 'home', 'home.xd.component.html')) };
};

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('readProjectI18n', () => {
  it('reads the section with its tags canonical, its paths absolute and its defaults filled in', () => {
    const { dir, project } = read({ i18n: { sourceLocale: 'en-us', locales: { 'pt-br': 'locale/pt.json', it: 'locale/it.json' } } });

    expect(project).toEqual({
      sourceLocale: 'en-US',
      source: join(dir, 'locale', 'messages.en-US.json'),
      locales: { 'pt-BR': [join(dir, 'locale', 'pt.json')], it: [join(dir, 'locale', 'it.json')] },
      missing: 'warning',
      mode: 'build',
      url: 'prefix'
    });
  });

  it('reads the source and the missing option, and a section with no language', () => {
    const { dir, project } = read({ ssr: { entry: 'x' }, i18n: { sourceLocale: 'en', source: 'i18n/en.json', missing: 'ignore' } });

    expect(project).toEqual({ sourceLocale: 'en', source: join(dir, 'i18n', 'en.json'), locales: {}, missing: 'ignore', mode: 'build', url: 'prefix' });
  });

  it('reads the mode and what the URLs tell', () => {
    expect(read({ i18n: { sourceLocale: 'en', mode: 'runtime' } }).project).toMatchObject({ mode: 'runtime', url: 'prefix' });
    expect(read({ i18n: { sourceLocale: 'en', mode: 'runtime', url: 'none' } }).project).toMatchObject({ mode: 'runtime', url: 'none' });
  });

  it.each([
    ['no file content', ''],
    ['a file that is not JSON', '{ "i18n": '],
    ['a file that is not an object', '[]'],
    ['a null file', 'null'],
    ['no section', {}],
    ['a section that is no object', { i18n: 'en' }],
    ['a null section', { i18n: null }],
    ['a section that is an array', { i18n: [] }],
    ['a key it does not know', { i18n: { sourceLocale: 'en', other: 1 } }],
    ['no source language', { i18n: {} }],
    ['a source language that is no text', { i18n: { sourceLocale: 1 } }],
    ['a source language that is no tag', { i18n: { sourceLocale: 'not a tag' } }],
    ['a missing option that is none of the ones allowed', { i18n: { sourceLocale: 'en', missing: 'skip' } }],
    ['a mode that is none of the ones allowed', { i18n: { sourceLocale: 'en', mode: 'dynamic' } }],
    ['a url that is none of the ones allowed', { i18n: { sourceLocale: 'en', mode: 'runtime', url: 'domain' } }],
    ['a url out of the mode runtime', { i18n: { sourceLocale: 'en', url: 'prefix' } }],
    ['languages that are no object', { i18n: { sourceLocale: 'en', locales: 'it' } }],
    ['languages that are null', { i18n: { sourceLocale: 'en', locales: null } }],
    ['languages that are an array', { i18n: { sourceLocale: 'en', locales: [] } }],
    ['a source catalog that is no JSON file', { i18n: { sourceLocale: 'en', source: 'locale/en.txt' } }],
    ['a source catalog that is no text', { i18n: { sourceLocale: 'en', source: 1 } }],
    ['a source catalog outside of the project', { i18n: { sourceLocale: 'en', source: '../en.json' } }],
    ['a source catalog that is an absolute path', { i18n: { sourceLocale: 'en', source: '/tmp/en.json' } }],
    ['a language that is no tag', { i18n: { sourceLocale: 'en', locales: { 'not a tag': 'locale/it.json' } } }],
    ['the source language among the translated ones', { i18n: { sourceLocale: 'en', locales: { EN: 'locale/en.json' } } }],
    ['a language twice', { i18n: { sourceLocale: 'en', locales: { it: 'locale/a.json', IT: 'locale/b.json' } } }],
    ['a catalog that is no JSON file', { i18n: { sourceLocale: 'en', locales: { it: 'locale/it' } } }],
    ['a language with no file', { i18n: { sourceLocale: 'en', locales: { it: [] } } }],
    ['a file twice in a language', { i18n: { sourceLocale: 'en', locales: { it: ['locale/a.json', 'locale/a.json'] } } }],
    ['a file two catalogs share', { i18n: { sourceLocale: 'en', locales: { it: 'locale/a.json', de: 'locale/a.json' } } }],
    ['the file of the source catalog for a language', { i18n: { sourceLocale: 'en', locales: { it: 'locale/messages.en.json' } } }]
  ])('gives nothing for %s', (_name, config) => {
    expect(read(config).project).toBeUndefined();
  });

  it('reads no file larger than anyone writes', () => {
    const { dir } = read({ i18n: { sourceLocale: 'en' } });
    const config = join(dir, 'xaendar.json');
    writeFileSync(config, readFileSync(config, 'utf-8') + ' '.repeat(10 * 1024 * 1024));
    utimesSync(config, new Date(0), new Date(0));

    expect(readProjectI18n(join(dir, 'src', 'a.xd.component.html'))).toBeUndefined();
  });

  it('gives nothing for a template outside of any project', () => {
    expect(readProjectI18n(join(tmpdir(), 'xd-no-project-here', 'a', 'a.xd.component.html'))).toBeUndefined();
  });

  it('gives nothing for a catalog on another drive of Windows', async () => {
    const { dir } = read({ i18n: { sourceLocale: 'en', source: 'D:en.json' } });
    vi.resetModules();
    vi.doMock('node:path', async importOriginal => {
      const path = await importOriginal<typeof import('node:path')>();
      const { isAbsolute, relative, resolve } = path.win32;
      // The folders as Windows names them, the file read where it is
      return { ...path, isAbsolute, relative: (_from: string, to: string) => relative('C:\\app', to), resolve: (from: string, to: string) => to === 'xaendar.json' ? join(from, to) : resolve('C:\\app', to) };
    });

    try {
      const windows = await import('./project-i18n.utils');
      expect(windows.readProjectI18n(join(dir, 'home.xd.component.html'))).toBeUndefined();
      const { dir: other } = read({ i18n: { sourceLocale: 'en', source: 'C:en.json' } });
      expect(windows.readProjectI18n(join(other, 'home.xd.component.html'))?.source).toBe('C:\\app\\en.json');
    } finally {
      vi.doUnmock('node:path');
      vi.resetModules();
    }
  });

  it('reads the file again when it changes, and never otherwise', () => {
    const { dir, project } = read({ i18n: { sourceLocale: 'en' } });
    const template = join(dir, 'src', 'home', 'home.xd.component.html');
    const config = join(dir, 'xaendar.json');

    expect(readProjectI18n(template)).toBe(project);

    writeFileSync(config, JSON.stringify({ i18n: { sourceLocale: 'de' } }));
    const later = new Date(Date.now() + 5_000);
    utimesSync(config, later, later);
    expect(readProjectI18n(template)?.sourceLocale).toBe('de');

    writeFileSync(config, '{');
    utimesSync(config, new Date(Date.now() + 10_000), new Date(Date.now() + 10_000));
    expect(readProjectI18n(template)).toBeUndefined();
  });
});
