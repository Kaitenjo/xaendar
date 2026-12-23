import { describe, expect, it } from 'vitest';
import { NEW_SOURCE_LOCALE, NEW_TRANSLATION, newI18nConfig } from './i18n-config';

describe('newI18nConfig()', () => {
  it('builds the messages in English, translated into Italian, whose catalog the project holds', () => {
    expect(newI18nConfig()).toEqual({ sourceLocale: 'en', locales: { it: 'locale/messages.it.json' } });
    expect(NEW_SOURCE_LOCALE).toBe('en');
    expect(NEW_TRANSLATION).toEqual({ locale: 'it', catalog: 'locale/messages.it.json' });
  });
});
