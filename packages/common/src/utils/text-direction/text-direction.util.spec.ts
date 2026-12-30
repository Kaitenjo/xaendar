import { afterEach, describe, expect, it, vi } from 'vitest';
import { getTextDirection } from './text-direction.util';

afterEach(() => vi.unstubAllGlobals());

/**
 * The direction `Intl.Locale` gives of the text of a locale, in the form of the runtime: a `getTextInfo()` method, or a
 * `textInfo` property in Node 22.
 */
type LocaleTextInfo = {
  readonly getTextInfo?: () => { readonly direction?: string };
  readonly textInfo?: { readonly direction?: string };
};

describe('getTextDirection', () => {
  it.each(['ar', 'ar-EG', 'he', 'fa', 'ur-PK', 'ps', 'sd', 'yi', 'dv', 'ckb', 'ug', 'ks', 'syr', 'nqo', 'rhg', 'mid', 'smp'])('reads the language %s as right to left', tag => {
    expect(getTextDirection(tag)).toBe('rtl');
  });

  it.each(['en', 'it', 'pt-BR', 'zh', 'ja', 'ru', 'ku', 'ku-TR'])('reads the language %s as left to right', tag => {
    expect(getTextDirection(tag)).toBe('ltr');
  });

  it.each(['az-Arab', 'ks-Arab', 'pa-Arab', 'ku-Arab', 'lad-Hebr', 'dv-Thaa', 'man-Nkoo', 'syr-Syrc', 'ff-Adlm'])('reads the script of %s as right to left, whatever its language', tag => {
    expect(getTextDirection(tag)).toBe('rtl');
  });

  it.each(['ur-Latn', 'ar-Latn', 'ku-Latn', 'he-Cyrl', 'fa-Latn'])('reads the script of %s as left to right, whatever its language', tag => {
    expect(getTextDirection(tag)).toBe('ltr');
  });

  it.each([['pa', 'ltr'], ['pa-PK', 'rtl'], ['uz', 'ltr'], ['uz-AF', 'rtl'], ['az', 'ltr'], ['az-IR', 'rtl']] as const)('reads %s as %s, by the script its language has in the region', (tag, direction) => {
    expect(getTextDirection(tag)).toBe(direction);
  });

  it('gives the direction Node tells for every language of two letters', () => {
    const letters = [...'abcdefghijklmnopqrstuvwxyz'];
    // Avestan, whose script only scholars write
    const tags = letters.flatMap(first => letters.map(second => `${first}${second}`)).filter(tag => tag !== 'ae');
    const told = tags.map(tag => {
      const locale = new Intl.Locale(tag) as unknown as LocaleTextInfo;
      return `${tag} ${(locale.getTextInfo?.() ?? locale.textInfo)?.direction}`;
    });

    expect(tags.map(tag => `${tag} ${getTextDirection(tag)}`)).toEqual(told);
  });

  it('gives it whatever the browser tells, as Safari does of a language it has no data of', () => {
    vi.stubGlobal('Intl', { Locale: class extends Intl.Locale {
      public readonly textInfo = { direction: 'ltr' };

      public getTextInfo(): { readonly direction: string } {
        return this.textInfo;
      }
    } });

    expect(getTextDirection('dv')).toBe('rtl');
  });

  it('throws a RangeError for a tag that is no language', () => {
    expect(() => getTextDirection('not_a_tag')).toThrow(RangeError);
  });
});
