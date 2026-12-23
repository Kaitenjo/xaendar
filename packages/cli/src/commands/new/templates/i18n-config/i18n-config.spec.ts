import { describe, expect, it } from 'vitest';
import { NEW_SOURCE_LOCALE, NEW_TRANSLATION, newI18nConfig } from './i18n-config';

describe('newI18nConfig()', () => {
  it('builds the messages in English, translated into Italian, whose catalog the project holds', () => {
    expect(newI18nConfig('build', true)).toEqual({ sourceLocale: 'en', locales: { it: 'locale/messages.it.json' } });
    expect(NEW_SOURCE_LOCALE).toBe('en');
    expect(NEW_TRANSLATION).toEqual({ locale: 'it', catalog: 'locale/messages.it.json' });
  });

  it('tells the mode runtime, and whether the paths tell the language, as they do with a router', () => {
    expect(newI18nConfig('runtime', true)).toEqual({ mode: 'runtime', url: 'prefix', sourceLocale: 'en', locales: { it: 'locale/messages.it.json' } });
    expect(newI18nConfig('runtime', false)).toMatchObject({ mode: 'runtime', url: 'none' });
  });
});
