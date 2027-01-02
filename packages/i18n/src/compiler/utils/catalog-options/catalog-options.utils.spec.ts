import { describe, expect, it } from 'vitest';
import { readCatalogOptions } from './catalog-options.utils';

describe('readCatalogOptions', () => {
  it('reads the locale, the catalog and what to do with a missing translation', () => {
    const catalog = { a: 'b' };

    expect(readCatalogOptions({ locale: 'pt-BR', catalog, missing: 'error' })).toEqual({ locale: 'pt-BR', catalog, missing: 'error' });
    expect(readCatalogOptions({ locale: 'it' })).toEqual({ locale: 'it', catalog: undefined, missing: undefined });
  });

  it.each([undefined, null, 'it', ['it'], 4])('rejects %j: the options are an object', options => {
    expect(() => readCatalogOptions(options)).toThrow('The options of @xaendar/i18n are an object: write { locale: \'it\'');
  });

  it.each([[{}, 'none is given'], [{ locale: '' }, '"" is not one'], [{ locale: 'it IT' }, '"it IT" is not one'], [{ locale: 5 }, 'none is given']])('rejects the locale of %j', (options, said) => {
    expect(() => readCatalogOptions(options)).toThrow(said);
    expect(() => readCatalogOptions(options)).toThrow('The locale of @xaendar/i18n is a BCP 47 tag');
  });

  it('reads the options showing the messages before their translations as the ones of a build in the source locale', () => {
    expect(readCatalogOptions({ locale: 'en', pseudo: true })).toEqual({ locale: 'en', pseudo: true });
    expect(readCatalogOptions({ mode: 'runtime', sourceLocale: 'en', catalogs: { it: {} }, pseudo: true })).toEqual({ locale: 'en', pseudo: true });
    expect(readCatalogOptions({ mode: 'runtime', sourceLocale: 'en', pseudo: false })).toEqual({ mode: 'runtime', sourceLocale: 'en' });
    expect(() => readCatalogOptions({ locale: 'en', pseudo: 'yes' })).toThrow('The pseudo of @xaendar/i18n is true');
  });

  it('rejects a catalog that is not an object', () => {
    for (const catalog of [null, 'x', ['a'], 1]) {
      expect(() => readCatalogOptions({ locale: 'it', catalog })).toThrow('The catalog of @xaendar/i18n is an object holding the translation of each message by its id');
    }
  });

  it('rejects another way of treating a missing translation', () => {
    expect(() => readCatalogOptions({ locale: 'it', missing: 'fail' })).toThrow('The missing option of @xaendar/i18n is one of \'error\', \'warning\', \'ignore\'');
  });

  it('rejects an option it does not read, which is a typo', () => {
    expect(() => readCatalogOptions({ locale: 'it', catalogs: {} })).toThrow('@xaendar/i18n reads no option "catalogs": its options are locale, catalog, missing');
  });
});

describe('readCatalogOptions with the mode of a build holding every locale', () => {
  const RUNTIME = { mode: 'runtime', sourceLocale: 'en' };

  it('reads the source locale, the catalogs and what to do with a missing translation', () => {
    const catalogs = { it: { a: 'b' }, 'pt-BR': {} };

    expect(readCatalogOptions({ ...RUNTIME, catalogs, missing: 'error' })).toEqual({ ...RUNTIME, catalogs, missing: 'error' });
    expect(readCatalogOptions(RUNTIME)).toEqual({ ...RUNTIME, catalogs: undefined, missing: undefined });
  });

  it.each(['build', '', null, 1])('rejects the mode %j, telling how both builds are written', mode => {
    expect(() => readCatalogOptions({ mode, locale: 'it' })).toThrow('The mode of @xaendar/i18n is \'runtime\', for a build holding every locale, as in { mode: \'runtime\', sourceLocale: \'en\'');
  });

  it('rejects a source locale that is missing or no tag', () => {
    expect(() => readCatalogOptions({ mode: 'runtime' })).toThrow('The sourceLocale of @xaendar/i18n is a BCP 47 tag, a text such as \'it\' or \'pt-BR\': none is given, write { mode: \'runtime\'');
    expect(() => readCatalogOptions({ mode: 'runtime', sourceLocale: 'e n' })).toThrow('"e n" is not one');
  });

  it('rejects catalogs that are not held by locale', () => {
    for (const catalogs of [null, 'x', ['a'], 1]) {
      expect(() => readCatalogOptions({ ...RUNTIME, catalogs })).toThrow('The catalogs of @xaendar/i18n are an object holding, by locale, the translation of each message by its id: write');
    }

    for (const catalogs of [{ it: {}, 'i t': {} }, { it: {}, 'i t': 'x' }]) {
      expect(() => readCatalogOptions({ ...RUNTIME, catalogs })).toThrow('which the one of "i t" is not');
    }

    expect(() => readCatalogOptions({ ...RUNTIME, catalogs: { it: 'Ciao' } })).toThrow('which the one of "it" is not');
  });

  it('reads the names of the messages, and rejects what holds none by id', () => {
    expect(readCatalogOptions({ ...RUNTIME, names: { a: 'k3f' } })).toMatchObject({ names: { a: 'k3f' } });
    expect(() => readCatalogOptions({ ...RUNTIME, names: ['k3f'] })).toThrow('The names of @xaendar/i18n are what nameMessages(catalogs) gives');
  });

  it('rejects another way of treating a missing translation, and the options of a build in one locale', () => {
    expect(() => readCatalogOptions({ ...RUNTIME, missing: 'fail' })).toThrow('The missing option of @xaendar/i18n is one of \'error\', \'warning\', \'ignore\', as in { mode: \'runtime\'');
    expect(() => readCatalogOptions({ ...RUNTIME, locale: 'it' })).toThrow('@xaendar/i18n reads no option "locale": its options are mode, sourceLocale, catalogs, names, missing');
  });
});
