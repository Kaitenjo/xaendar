import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createLocaleState, reloadLocaleCatalog } from './i18n-locale.utils';

describe('createLocaleState()', () => {
  it('gives the compiler extension the locale, its catalog and what a missing translation does, following no file', () => {
    const i18n = { locale: 'it', catalog: { a: 'b' }, missing: 'error' } as const;

    expect(createLocaleState(i18n)).toEqual({ i18n, i18nLocale: undefined, extensionOptions: { '@xaendar/i18n': i18n } });
    expect(createLocaleState({ locale: 'en' }).extensionOptions).toStrictEqual({ '@xaendar/i18n': { locale: 'en' } });
  });

  it('asks for the messages shown before their translations', () => {
    expect(createLocaleState({ locale: 'en', pseudo: true }).extensionOptions).toStrictEqual({ '@xaendar/i18n': { locale: 'en', pseudo: true } });
  });

  it('follows the files of a catalog, which is read again when one changes, the one before staying when it cannot be', () => {
    const catalog = vi.fn(() => ({ a: 'b' })).mockReturnValueOnce({ a: 'a' });
    const state = createLocaleState({ locale: 'it', catalog, files: ['locale/ch.json', 'locale/it.json'] });

    expect([...state.i18nLocale!.files]).toEqual(['locale/ch.json', 'locale/it.json'].map(file => resolve(file).replaceAll('\\', '/')));
    expect(state.extensionOptions).toStrictEqual({ '@xaendar/i18n': { locale: 'it', catalog: { a: 'a' } } });

    reloadLocaleCatalog(state);
    expect(state.extensionOptions).toStrictEqual({ '@xaendar/i18n': { locale: 'it', catalog: { a: 'b' } } });

    catalog.mockImplementationOnce(() => { throw new Error('Cannot read it.json'); });
    expect(() => reloadLocaleCatalog(state)).toThrow('Cannot read it.json');
    expect(state.extensionOptions).toStrictEqual({ '@xaendar/i18n': { locale: 'it', catalog: { a: 'b' } } });
  });
});
