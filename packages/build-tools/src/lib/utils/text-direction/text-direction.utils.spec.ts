import { afterEach, describe, expect, it, vi } from 'vitest';
import { getTextDirection } from './text-direction.utils';

afterEach(() => vi.unstubAllGlobals());

/**
 * Replaces `Intl.Locale` with a class giving what a runtime does.
 *
 * @param members - What its instances have besides the script and the language of the tag.
 */
function stubLocale(members: object): void {
  class FakeLocale {
    public readonly language: string;
    public readonly script: string | undefined;

    public constructor(tag: string) {
      const [language, second] = tag.split('-');
      this.language = language;
      this.script = second?.length === 4 ? second : undefined;
      Object.assign(this, members);
    }
  }

  vi.stubGlobal('Intl', { ...Intl, Locale: FakeLocale });
}

describe('getTextDirection', () => {
  it.each([['en', 'ltr'], ['it', 'ltr'], ['pt-BR', 'ltr'], ['ar', 'rtl'], ['ar-EG', 'rtl'], ['he', 'rtl'], ['fa-IR', 'rtl'], ['ckb', 'rtl'], ['ur-Latn', 'ltr'], ['az-Arab', 'rtl']] as const)('reads %s as %s from the runtime', (tag, direction) => {
    expect(getTextDirection(tag)).toBe(direction);
  });

  it('reads getTextInfo() of the runtime', () => {
    stubLocale({ getTextInfo: () => ({ direction: 'rtl' }) });

    expect(getTextDirection('en')).toBe('rtl');
  });

  it('reads the textInfo of the first runtimes', () => {
    stubLocale({ textInfo: { direction: 'rtl' } });

    expect(getTextDirection('en')).toBe('rtl');
    stubLocale({ textInfo: { direction: 'ltr' } });
    expect(getTextDirection('ar')).toBe('ltr');
  });

  describe('without the direction of the runtime', () => {
    it.each(['ar', 'ar-EG', 'he', 'fa', 'ur-PK', 'ps', 'sd', 'yi', 'dv', 'ku', 'ckb'])('reads the language %s as right to left', tag => {
      stubLocale({});

      expect(getTextDirection(tag)).toBe('rtl');
    });

    it.each(['en', 'it', 'pt-BR', 'zh', 'ja', 'ru'])('reads the language %s as left to right', tag => {
      stubLocale({});

      expect(getTextDirection(tag)).toBe('ltr');
    });

    it.each(['az-Arab', 'ks-Arab', 'pa-Arab', 'x-Hebr', 'dv-Thaa', 'man-Nkoo', 'syr-Syrc'])('reads the script of %s as right to left, whatever its language', tag => {
      stubLocale({});

      expect(getTextDirection(tag)).toBe('rtl');
    });

    it.each(['ur-Latn', 'ar-Latn', 'ku-Latn', 'he-Cyrl', 'fa-Latn'])('reads the script of %s as left to right, whatever its language', tag => {
      stubLocale({});

      expect(getTextDirection(tag)).toBe('ltr');
    });

    it('ignores a direction that is neither ltr nor rtl', () => {
      stubLocale({ getTextInfo: () => ({ direction: 'auto' }) });

      expect(getTextDirection('ar')).toBe('rtl');
      expect(getTextDirection('en')).toBe('ltr');
    });
  });

  it('throws a RangeError for a tag that is no language', () => {
    expect(() => getTextDirection('not_a_tag')).toThrow(RangeError);
  });
});
