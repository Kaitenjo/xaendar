import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { canonicalizeLocale, findI18nConfigProblem, getDefaultSourcePath, isCatalogPath, resolveI18nConfig } from './i18n-config.utils';

describe('canonicalizeLocale()', () => {
  it('writes a tag in its canonical form', () => {
    expect(canonicalizeLocale('pt-br')).toBe('pt-BR');
    expect(canonicalizeLocale('EN')).toBe('en');
  });

  it('gives nothing for what is not a tag', () => {
    expect(canonicalizeLocale('en_US')).toBeUndefined();
    expect(canonicalizeLocale('')).toBeUndefined();
  });
});

describe('getDefaultSourcePath()', () => {
  it('names the catalog after the language of the messages', () => {
    expect(getDefaultSourcePath('en-US')).toBe('locale/messages.en-US.json');
  });
});

describe('isCatalogPath()', () => {
  it('accepts the path of a JSON file', () => {
    expect(isCatalogPath('locale/messages.it.json')).toBe(true);
  });

  it.each([[''], ['.json'], ['messages'], ['messages.json5'], [4], [undefined]])('refuses %j', value => {
    expect(isCatalogPath(value)).toBe(false);
  });
});

describe('findI18nConfigProblem()', () => {
  const dir = join('/projects', 'shop');

  it('finds nothing in a section that is right', () => {
    expect(findI18nConfigProblem({ sourceLocale: 'en' }, dir)).toBeUndefined();
    expect(findI18nConfigProblem({ sourceLocale: 'en', source: 'a/b.json', locales: { it: './locale/it.json', fr: 'locale/fr.json' } }, dir)).toBeUndefined();
  });

  it('names the field and what it must be for each thing that is wrong', () => {
    expect(findI18nConfigProblem({ sourceLocale: 'en', locales: { it: '../it.json' } }, dir)).toEqual({ field: 'i18n.locales["it"]', expected: 'a path inside the folder of the project, as "locale/messages.it.json", not "../it.json"' });
    expect(findI18nConfigProblem({ sourceLocale: 'en', source: 'src/../../x.json' }, dir)).toEqual({ field: 'i18n.source', expected: 'a path inside the folder of the project, as "locale/messages.en.json", not "src/../../x.json"' });
    expect(findI18nConfigProblem({ sourceLocale: 'en', locales: { xx_YY: 'x.json' } }, dir)?.field).toBe('i18n.locales["xx_YY"]');
  });
});

describe('resolveI18nConfig()', () => {
  it('canonicalizes the tags, resolves the paths against the folder and fills in the defaults', () => {
    expect(resolveI18nConfig({ sourceLocale: 'EN', locales: { 'pt-br': 'l/pt.json' } }, '/projects/shop')).toEqual({
      dir: '/projects/shop',
      sourceLocale: 'en',
      source: resolve('/projects/shop', 'locale/messages.en.json'),
      locales: { 'pt-BR': resolve('/projects/shop', 'l/pt.json') },
      missing: 'warning',
      mode: 'build',
      url: 'prefix'
    });
  });

  it('keeps the mode and what the URLs tell', () => {
    expect(resolveI18nConfig({ sourceLocale: 'en', mode: 'runtime' }, '/projects/shop')).toMatchObject({ mode: 'runtime', url: 'prefix' });
    expect(resolveI18nConfig({ sourceLocale: 'en', mode: 'runtime', url: 'none' }, '/projects/shop')).toMatchObject({ mode: 'runtime', url: 'none' });
  });
});
