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
