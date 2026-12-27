import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CompiledCatalog } from '../../types/compiled-catalog.type';

beforeAll(() => loadSignals());

/**
 * A catalog a test lets arrive, or fail, when it wants.
 */
type Deferred = { readonly resolve: (catalog: CompiledCatalog) => void; readonly reject: (error: Error) => void };

let root: { lang: string; dir: string };

beforeEach(() => {
  root = { lang: '', dir: '' };
  vi.stubGlobal('document', { documentElement: root });
  vi.stubGlobal('navigator', { languages: ['en'] });
});

afterEach(() => vi.unstubAllGlobals());

/**
 * Loads the package anew.
 */
async function load(): Promise<typeof import('../../public-api')> {
  vi.resetModules();
  return import('../../public-api');
}

/**
 * The loader of a catalog, counting its calls.
 */
const loader = (catalog: CompiledCatalog) => vi.fn(() => Promise.resolve({ default: catalog }));

/**
 * The loader of a catalog the test settles, one per call.
 */
function deferred(): { readonly load: () => Promise<{ default: CompiledCatalog }>; readonly calls: Deferred[] } {
  const calls = new Array<Deferred>();
  return {
    load: () => new Promise((resolve, reject) => calls.push({ resolve: catalog => resolve({ default: catalog }), reject })),
    calls
  };
}

describe('startI18n', () => {
  it.each([
    ['the lang of the document', 'it-IT', ['fr'], 'it'],
    ['the language of the browser without one', '', ['pt-PT'], 'pt-BR'],
    ['the first language of the browser the application has', '', ['fr-FR', 'it-IT', 'en-US'], 'it'],
    ['the source locale when the application has no language of the browser', '', ['fr', 'ja'], 'en'],
    ['the source locale when the runtime tells no language', '', undefined, 'en'],
    ['the source locale of a page in a language the application has not', 'ja', ['it'], 'en'],
    ['the source locale of a page in it', 'en-GB', ['it'], 'en']
  ])('starts in %s', async (_name, lang, languages, expected) => {
    root.lang = lang;
    vi.stubGlobal('navigator', languages && { languages });
    const { startI18n, locale } = await load();
    const it = loader({});
    const pt = loader({});

    await startI18n({ sourceLocale: 'en', locales: { it, 'pt-BR': pt } });

    expect(locale()).toBe(expected);
    expect(root).toEqual({ lang: expected, dir: 'ltr' });
    expect(it).toHaveBeenCalledTimes(expected === 'it' ? 1 : 0);
    expect(pt).toHaveBeenCalledTimes(expected === 'pt-BR' ? 1 : 0);
  });

  it('starts in the locale of the options, chosen among the ones of the application', async () => {
    const { startI18n, locale } = await load();
    const catalogs = { sourceLocale: 'en', locales: { it: loader({}) } };

    await startI18n(catalogs, { locale: 'it-CH' });
    expect(locale()).toBe('it');
    await startI18n(catalogs, { locale: 'fr' });
    expect(locale()).toBe('en');
  });

  it('starts in the first locale of a list the application has, skipping what is not there', async () => {
    const { startI18n, locale } = await load();
    const catalogs = { sourceLocale: 'en', locales: { it: loader({}), de: loader({}) } };

    await startI18n(catalogs, { locale: [null, undefined, '', 'fr-FR', 'de-CH', 'it'] });
    expect(locale()).toBe('de');
    await startI18n(catalogs, { locale: ['it', 'de'] });
    expect(locale()).toBe('it');
    await startI18n(catalogs, { locale: ['fr', 'en-GB', 'it'] });
    expect(locale()).toBe('en');
    root.lang = 'it';
    await startI18n(catalogs, { locale: ['fr'] });
    expect(locale()).toBe('en');
  });

  it('resolves once the catalog of the locale is there, whose texts the messages then show', async () => {
    root.lang = 'it';
    const { startI18n, locale, _translate } = await load();
    const { load: loadCatalog, calls } = deferred();
    let started = false;
    const start = startI18n({ sourceLocale: 'en', locales: { it: loadCatalog } }).then(() => started = true);
    await Promise.resolve();

    expect(started).toBe(false);
    expect(locale()).toBe('en');
    expect(_translate('hello', 'Hello')).toBe('Hello');

    calls[0].resolve({ hello: 'Ciao' });
    await start;
    expect(locale()).toBe('it');
    expect(_translate('hello', 'Hello')).toBe('Ciao');
  });

  it('rejects when the catalog fails to load, in the source locale, which setLocale leaves once it loads', async () => {
    root.lang = 'it';
    const { startI18n, setLocale, locale } = await load();
    const load$ = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ default: {} });

    await expect(startI18n({ sourceLocale: 'en', locales: { it: load$ } })).rejects.toThrow('offline');
    expect(locale()).toBe('en');
    await setLocale('it');
    expect(locale()).toBe('it');
  });

  it('loads the catalog of the source locale too, when the application gives it one', async () => {
    const { startI18n, _translate } = await load();
    await startI18n({ sourceLocale: 'en', locales: { en: loader({ hello: 'Hi' }) } });

    expect(_translate('hello', 'Hello')).toBe('Hi');
  });

  it('gives no text for an id named like a member of every object', async () => {
    root.lang = 'it';
    const { startI18n, _translate } = await load();
    await startI18n({ sourceLocale: 'en', locales: { it: loader({}) } });

    expect(_translate('constructor', 'Hello')).toBe('Hello');
  });

  it('holds the messages once, in the object of the module', async () => {
    root.lang = 'it';
    const { startI18n } = await load();
    const { LOADED_CATALOGS } = await import('../loaded-catalogs/loaded-catalogs.utils');
    const catalog: CompiledCatalog = { hello: 'Ciao' };
    await startI18n({ sourceLocale: 'en', locales: { it: () => Promise.resolve({ default: catalog }) } });

    expect(LOADED_CATALOGS.get('it')).toBe(catalog);
  });

  it('replaces the catalogs of an application starting again', async () => {
    root.lang = 'it';
    const { startI18n, _translate } = await load();
    await startI18n({ sourceLocale: 'en', locales: { it: loader({ hello: 'Ciao' }) } });
    await startI18n({ sourceLocale: 'en', locales: { it: loader({ hello: 'Salve' }) } });

    expect(_translate('hello', 'Hello')).toBe('Salve');
  });

  describe('on the server', () => {
    beforeEach(() => vi.stubGlobal('document', undefined));

    it('loads every catalog, which each page reads in its own locale', async () => {
      const { startI18n, locale, _translate } = await load();
      const it = loader({ hello: 'Ciao' });
      const de = loader({ hello: 'Hallo' });
      let page: string | undefined;
      vi.stubGlobal(Symbol.for('xaendar.locale') as unknown as string, () => page);

      await startI18n({ sourceLocale: 'en', locales: { it, de } });
      const read = (tag: string | undefined): readonly string[] => {
        page = tag;
        return [locale(), _translate('hello', 'Hello')];
      };

      expect(it).toHaveBeenCalledTimes(1);
      expect(de).toHaveBeenCalledTimes(1);
      expect(['it', 'de-AT', 'fr', 'en', undefined].map(read)).toEqual([['it', 'Ciao'], ['de', 'Hallo'], ['en', 'Hello'], ['en', 'Hello'], ['en', 'Hello']]);
    });

    it('loads only the one of the locale in the bundle of the browser', async () => {
      vi.stubGlobal('__XAENDAR_SERVER__', false);
      const { startI18n } = await load();
      const it = loader({});
      await startI18n({ sourceLocale: 'en', locales: { it } });

      expect(it).not.toHaveBeenCalled();
    });
  });
});

describe('setLocale with the catalogs of an application', () => {
  it('chooses a locale of the application, writes the lang and the dir of the page and loads each catalog once', async () => {
    const { startI18n, setLocale, locale } = await load();
    const ar = loader({});
    await startI18n({ sourceLocale: 'en', locales: { ar } });

    await setLocale('ar-EG');
    expect(locale()).toBe('ar');
    expect(root).toEqual({ lang: 'ar', dir: 'rtl' });
    await setLocale('en');
    expect(root).toEqual({ lang: 'en', dir: 'ltr' });
    await setLocale('ar');
    expect(ar).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the lang the document had when it started', 'it', ['en'], 'it'],
    ['the first language of the browser it has when the document had none', '', ['fr', 'it-IT'], 'it']
  ])('goes back with undefined to %s, not to the one it wrote', async (_name, lang, languages, expected) => {
    root.lang = lang;
    vi.stubGlobal('navigator', { languages });
    const { startI18n, setLocale, locale } = await load();
    await startI18n({ sourceLocale: 'en', locales: { it: loader({}), de: loader({}) } });
    await setLocale('de');
    expect(root.lang).toBe('de');

    await setLocale(undefined);
    expect(locale()).toBe(expected);
    expect(root.lang).toBe(expected);
  });

  it('goes back with undefined to the language of the browser, whatever the lang of the page, when it was given the locale to start in', async () => {
    root.lang = 'en';
    vi.stubGlobal('navigator', { languages: ['it-IT'] });
    const { startI18n, setLocale, locale } = await load();
    await startI18n({ sourceLocale: 'en', locales: { it: loader({}), de: loader({}) } }, { locale: 'de' });

    await setLocale(undefined);
    expect(locale()).toBe('it');
  });

  it('changes the locale at once when its catalog is loaded already', async () => {
    const { startI18n, setLocale, locale } = await load();
    await startI18n({ sourceLocale: 'en', locales: { it: loader({}) } });
    await setLocale('it');

    void setLocale('en');
    expect(locale()).toBe('en');
    void setLocale('it');
    expect(locale()).toBe('it');
  });

  it('changes the texts and the formats together, once, when the catalog arrives', async () => {
    const { startI18n, setLocale, locale, formatNumber, _translate } = await load();
    const { effect } = await import('@xaendar/reactivity');
    const { load: loadCatalog, calls } = deferred();
    await startI18n({ sourceLocale: 'en', locales: { de: loadCatalog } });
    const seen = new Array<string>();
    const stop = effect(() => { seen.push(`${_translate('total', 'Total')} ${formatNumber(1234.5)} ${locale()}`); });
    const flush = () => new Promise(resolve => setTimeout(resolve));
    await flush();

    const change = setLocale('de');
    await flush();
    expect(seen).toEqual(['Total 1,234.5 en']);
    calls[0].resolve({ total: 'Summe' });
    await change;
    await flush();
    expect(seen).toEqual(['Total 1,234.5 en', 'Summe 1.234,5 de']);
    stop();
  });

  it('rejects a locale the application does not have, naming the ones it has, and an invalid tag', async () => {
    const { startI18n, setLocale, locale } = await load();
    await startI18n({ sourceLocale: 'en', locales: { it: loader({}), 'pt-BR': loader({}) } });

    await expect(setLocale('fr')).rejects.toEqual(new RangeError('setLocale: the application has no locale for "fr": it has en, it, pt-BR'));
    await expect(setLocale('not_a_tag')).rejects.toEqual(new RangeError('setLocale: "not_a_tag" is not a language tag'));
    expect(locale()).toBe('en');
  });

  it.each(['arrives', 'fails'] as const)('leaves the last call win: the catalog of the one before changes nothing when it %s', async outcome => {
    const { startI18n, setLocale, locale } = await load();
    const { load: loadCatalog, calls } = deferred();
    await startI18n({ sourceLocale: 'en', locales: { it: loadCatalog, de: loader({}) } });

    const first = setLocale('it');
    const second = setLocale('de');
    await second;
    expect(locale()).toBe('de');
    outcome === 'arrives' ? calls[0].resolve({}) : calls[0].reject(new Error('offline'));
    await expect(first).resolves.toBeUndefined();
    expect(locale()).toBe('de');
    expect(root.lang).toBe('de');
  });

  it('rejects a catalog that fails to load, leaving the locale, and tries again at the next call', async () => {
    const { startI18n, setLocale, locale, _translate } = await load();
    const { load: loadCatalog, calls } = deferred();
    await startI18n({ sourceLocale: 'en', locales: { it: loadCatalog } });

    const failed = setLocale('it');
    calls[0].reject(new Error('offline'));
    await expect(failed).rejects.toThrow('offline');
    expect(locale()).toBe('en');
    expect(root.lang).toBe('en');

    const retried = setLocale('it');
    calls[1].resolve({ hello: 'Ciao' });
    await retried;
    expect(locale()).toBe('it');
    expect(_translate('hello', 'Hello')).toBe('Ciao');
  });
});
