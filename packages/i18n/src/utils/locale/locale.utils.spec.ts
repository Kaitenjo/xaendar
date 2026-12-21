import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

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

    expect(() => setLocale(tag)).toThrow(new RangeError(`setLocale: "${tag}" is not a language tag`));
    expect(locale()).toBe('en');
  });
});
