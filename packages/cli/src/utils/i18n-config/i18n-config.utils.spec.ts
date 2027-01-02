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

  it('accepts a list of files for a language, whose others are shared or the one of another language', () => {
    expect(findI18nConfigProblem({ sourceLocale: 'en', locales: { 'pt-BR': ['l/pt-BR.json', 'l/pt.json'], pt: 'l/pt.json', 'es-MX': ['l/es-MX.json', 'l/es-419.json'], 'es-AR': ['l/es-AR.json', 'l/es-419.json'] } }, dir)).toBeUndefined();
  });

  it.each([
    [{ pt: 'l/pt.json', 'pt-BR': ['l/pt.json', 'l/shared.json'] }, 'a first file of its own, "l/pt.json" is the one of i18n.locales["pt"]'],
    [{ 'pt-BR': ['l/pt-BR.json', './l/pt-BR.json'] }, 'a list of files each written once, without the one of i18n.source, not "./l/pt-BR.json"'],
    [{ 'pt-BR': ['l/pt-BR.json', 'l/pt.json', 'l/../l/pt.json'] }, 'a list of files each written once, without the one of i18n.source, not "l/../l/pt.json"'],
    [{ 'pt-BR': ['l/pt-BR.json', 'locale/messages.en.json'] }, 'a list of files each written once, without the one of i18n.source, not "locale/messages.en.json"'],
    [{ 'pt-BR': ['l/pt-BR.json', '../pt.json'] }, 'a path inside the folder of the project, as "locale/messages.pt-BR.json", not "../pt.json"']
  ])('refuses the files %j', (locales, expected) => {
    expect(findI18nConfigProblem({ sourceLocale: 'en', locales }, dir)).toEqual({ field: 'i18n.locales["pt-BR"]', expected });
  });

  it('names the field and what it must be for each thing that is wrong', () => {
    expect(findI18nConfigProblem({ sourceLocale: 'en', locales: { it: '../it.json' } }, dir)).toEqual({ field: 'i18n.locales["it"]', expected: 'a path inside the folder of the project, as "locale/messages.it.json", not "../it.json"' });
    expect(findI18nConfigProblem({ sourceLocale: 'en', source: 'src/../../x.json' }, dir)).toEqual({ field: 'i18n.source', expected: 'a path inside the folder of the project, as "locale/messages.en.json", not "src/../../x.json"' });
    expect(findI18nConfigProblem({ sourceLocale: 'en', locales: { xx_YY: 'x.json' } }, dir)?.field).toBe('i18n.locales["xx_YY"]');
  });
});

describe('resolveI18nConfig()', () => {
  it('canonicalizes the tags, resolves the paths against the folder and fills in the defaults', () => {
    expect(resolveI18nConfig({ sourceLocale: 'EN', locales: { 'pt-br': ['l/br.json', 'l/pt.json'], it: 'l/it.json' } }, '/projects/shop')).toEqual({
      dir: '/projects/shop',
      sourceLocale: 'en',
      source: resolve('/projects/shop', 'locale/messages.en.json'),
      locales: { 'pt-BR': [resolve('/projects/shop', 'l/br.json'), resolve('/projects/shop', 'l/pt.json')], it: [resolve('/projects/shop', 'l/it.json')] },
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
