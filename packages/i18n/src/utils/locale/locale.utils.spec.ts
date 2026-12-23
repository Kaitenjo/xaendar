import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

beforeAll(() => loadSignals());

/**
 * Loads the module anew, so that a locale detected by an earlier spec is not kept.
 */
async function load(): Promise<typeof import('./locale.utils')> {
  vi.resetModules();
  return import('./locale.utils');
}

afterEach(() => vi.unstubAllGlobals());

describe('locale', () => {
  it('is the lang of the document, in its canonical case', async () => {
    vi.stubGlobal('document', { documentElement: { lang: 'en-gb' } });
    vi.stubGlobal('navigator', { language: 'fr' });

    expect((await load()).locale()).toBe('en-GB');
  });

  it('is the language of the browser when the document has no lang or an invalid one', async () => {
    vi.stubGlobal('navigator', { language: 'it-IT' });
    vi.stubGlobal('document', { documentElement: { lang: '' } });
    expect((await load()).locale()).toBe('it-IT');

    vi.stubGlobal('document', { documentElement: { lang: 'not_a_tag' } });
    expect((await load()).locale()).toBe('it-IT');
  });

  it('is English without a document and a browser, or when none gives a language tag', async () => {
    vi.stubGlobal('navigator', undefined);
    expect((await load()).locale()).toBe('en');

    vi.stubGlobal('navigator', { language: '' });
    expect((await load()).locale()).toBe('en');
  });

  it('reads the environment when first used, never when the module is loaded', async () => {
    vi.stubGlobal('document', { documentElement: { lang: 'it' } });
    const { locale } = await load();
    vi.stubGlobal('document', { documentElement: { lang: 'de' } });

    expect(locale()).toBe('de');
  });
});

describe('locale of a build in one locale', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is the locale the build was made for, before the lang of the document and the language of the browser', async () => {
    vi.stubGlobal('__XAENDAR_I18N__', { locale: 'pt-BR', dir: 'ltr', base: '/pt-BR/' });
    vi.stubGlobal('document', { documentElement: { lang: 'en' } });
    vi.stubGlobal('navigator', { language: 'fr' });

    expect((await load()).locale()).toBe('pt-BR');
  });

  it('is the locale of the build on the server, which renders no document', async () => {
    vi.stubGlobal('__XAENDAR_I18N__', { locale: 'it' });
    vi.stubGlobal('document', undefined);
    vi.stubGlobal('navigator', { language: 'en-US' });

    expect((await load()).locale()).toBe('it');
  });

  it('gives way to setLocale, and comes back with undefined', async () => {
    vi.stubGlobal('__XAENDAR_I18N__', { locale: 'it' });
    const { locale, setLocale } = await load();

    setLocale('de');
    expect(locale()).toBe('de');
    setLocale(undefined);
    expect(locale()).toBe('it');
  });

  it('is ignored when it holds no tag, or nothing defines it', async () => {
    vi.stubGlobal('navigator', { language: 'fr' });
    vi.stubGlobal('__XAENDAR_I18N__', undefined);
    expect((await load()).locale()).toBe('fr');

    vi.stubGlobal('__XAENDAR_I18N__', null);
    expect((await load()).locale()).toBe('fr');

    vi.stubGlobal('__XAENDAR_I18N__', { locale: 'not_a_tag' });
    expect((await load()).locale()).toBe('fr');
  });
});

describe('setLocale', () => {
  it('changes the locale, in its canonical case, which an effect reading it follows', async () => {
    vi.stubGlobal('navigator', undefined);
    const { locale, setLocale } = await load();
    const { effect } = await import('@xaendar/core/signals');
    const seen: string[] = [];
    const stop = effect(() => { seen.push(locale()); });
    await Promise.resolve();

    setLocale('pt-br');
    await Promise.resolve();

    expect(locale()).toBe('pt-BR');
    expect(seen).toEqual(['en', 'pt-BR']);
    stop();
  });

  it('goes back to the locale of the environment with undefined', async () => {
    vi.stubGlobal('document', { documentElement: { lang: 'it' } });
    const { locale, setLocale } = await load();

    setLocale('de');
    expect(locale()).toBe('de');
    setLocale(undefined);
    expect(locale()).toBe('it');
  });

  it.each([[''], ['not_a_tag'], ['e']])('rejects %j, leaving the locale as it was', async tag => {
    vi.stubGlobal('navigator', undefined);
    const { locale, setLocale } = await load();

    await expect(setLocale(tag)).rejects.toEqual(new RangeError(`setLocale: "${tag}" is not a language tag`));
    expect(locale()).toBe('en');
  });

  it('gives a promise already resolved without catalogs, the locale changed before it is returned', async () => {
    const { locale, setLocale } = await load();
    const changed = setLocale('de');

    expect(locale()).toBe('de');
    await expect(changed).resolves.toBeUndefined();
  });
});

describe('the locale of a page rendered on the server', () => {
  const key = Symbol.for('xaendar.locale');
  const page = { locale: undefined as string | undefined };

  beforeEach(() => vi.stubGlobal(key as unknown as string, () => page.locale));

  afterEach(() => page.locale = undefined);

  it('wins over the one set, and is read at each call, never kept from one page to the next', async () => {
    const { locale, setLocale } = await load();
    await setLocale('de');

    page.locale = 'it';
    expect(locale()).toBe('it');
    expect(locale.get()).toBe('it');
    page.locale = 'fr';
    expect(locale()).toBe('fr');
    page.locale = undefined;
    expect(locale()).toBe('de');
  });

  it('is one of the application, once it registered them', async () => {
    const { locale, setLocaleProject } = await load();
    setLocaleProject({ negotiate: tag => tag.slice(0, 2), change: () => Promise.resolve() });

    page.locale = 'it-CH';
    expect(locale()).toBe('it');
  });

  it('leaves it a signal: it gives its node, and a computed and an effect follow it', async () => {
    const { locale, setLocale } = await load();
    const { computed, effect } = await import('@xaendar/core/signals');
    const { NODE } = await import('../../../../core/src/signals/node/node.symbol');
    await setLocale('de');
    const upper = computed(() => locale().toUpperCase());
    const seen = new Array<string>();
    const stop = effect(() => { seen.push(upper()); });
    await Promise.resolve();
    await setLocale('it');
    await Promise.resolve();

    expect((locale as unknown as (key: symbol) => unknown)(NODE)).toBeInstanceOf(Signal.Computed);
    expect(seen).toEqual(['DE', 'IT']);
    stop();
  });

  it('is not read in the bundle of the browser', async () => {
    vi.stubGlobal('__XAENDAR_SERVER__', false);
    page.locale = 'it';
    const { locale, setLocale } = await load();
    await setLocale('de');

    expect(locale()).toBe('de');
  });
});
