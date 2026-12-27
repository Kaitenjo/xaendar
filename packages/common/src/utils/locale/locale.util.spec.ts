import { describe, expect, it } from 'vitest';
import { matchLocale, negotiateLocale } from './locale.util';

describe('negotiateLocale', () => {
  const locales = ['en', 'it', 'pt-BR', 'zh'];

  it.each([undefined, '', '   ', ',,', ';q=1', 'not a language', 'fr,de;q=0.5'])('gives the fallback for %j', header => {
    expect(negotiateLocale(header, locales, 'en')).toBe('en');
    expect(negotiateLocale(header, locales, 'it')).toBe('it');
  });

  it('gives the locale written the same, without case', () => {
    expect(negotiateLocale('it', locales, 'en')).toBe('it');
    expect(negotiateLocale('IT', locales, 'en')).toBe('it');
    expect(negotiateLocale('pt-br', locales, 'en')).toBe('pt-BR');
    expect(negotiateLocale('pt_BR', locales, 'en')).toBe('pt-BR');
  });

  it('gives the first locale of the language when the region or the script differ, or the tag has none', () => {
    expect(negotiateLocale('it-IT', locales, 'en')).toBe('it');
    expect(negotiateLocale('pt', locales, 'en')).toBe('pt-BR');
    expect(negotiateLocale('pt-PT', locales, 'en')).toBe('pt-BR');
    expect(negotiateLocale('zh-Hant-TW', locales, 'en')).toBe('zh');
  });

  it('gives the locale in the script of the preference, and the one of its language under its other code', () => {
    expect(negotiateLocale('zh-TW,zh;q=0.9,en-US;q=0.8,en;q=0.7', ['en', 'zh-Hans', 'zh-Hant'], 'en')).toBe('zh-Hant');
    expect(negotiateLocale('nb-NO,nb;q=0.9', ['en', 'no'], 'en')).toBe('no');
  });

  it('prefers the locale written the same to another one of the same language', () => {
    expect(negotiateLocale('pt-PT', ['pt-BR', 'pt-PT'], 'pt-BR')).toBe('pt-PT');
    expect(negotiateLocale('pt-PT', ['pt', 'pt-PT'], 'pt')).toBe('pt-PT');
    expect(negotiateLocale('pt', ['pt-PT', 'pt'], 'pt-PT')).toBe('pt');
  });

  it('follows the quality of the preferences, then the order they are written in', () => {
    expect(negotiateLocale('en;q=0.5, it;q=0.9', locales, 'zh')).toBe('it');
    expect(negotiateLocale('en;q=0.8, it;q=0.8', locales, 'zh')).toBe('en');
    expect(negotiateLocale('it;q=0.8, en;q=0.8', locales, 'zh')).toBe('it');
    expect(negotiateLocale('fr, it;q=0.9, en;q=0.8', locales, 'zh')).toBe('it');
    expect(negotiateLocale('it-IT,it;q=0.9,en-US;q=0.8,en;q=0.7', locales, 'zh')).toBe('it');
  });

  it('reads a quality without case or spaces, and one of up to three decimals', () => {
    expect(negotiateLocale('en; Q = 0.2 , it;q=0.234', locales, 'zh')).toBe('it');
    expect(negotiateLocale('en;q=0.2,it;q=1.000', locales, 'zh')).toBe('it');
    expect(negotiateLocale('en;q=0.2,it;q=1.', locales, 'zh')).toBe('it');
    expect(negotiateLocale('en;q=0.2,it;q=0.', locales, 'zh')).toBe('en');
    expect(negotiateLocale('en;q=0.2,it;q=0', locales, 'zh')).toBe('en');
  });

  it('skips the preferences whose quality is 0, out of range or not a number', () => {
    expect(negotiateLocale('it;q=0, en', locales, 'zh')).toBe('en');
    expect(negotiateLocale('it;q=1.5, en;q=0.5', locales, 'zh')).toBe('en');
    expect(negotiateLocale('it;q=-1, en;q=0.5', locales, 'zh')).toBe('en');
    expect(negotiateLocale('it;q=abc, en;q=0.5', locales, 'zh')).toBe('en');
    expect(negotiateLocale('it;q=0.1234, en;q=0.5', locales, 'zh')).toBe('en');
  });

  it('ignores the parameters that are no quality', () => {
    expect(negotiateLocale('it;level=1, en;q=0.5', locales, 'zh')).toBe('it');
    expect(negotiateLocale('it;level=1;q=0.2, en;q=0.5', locales, 'zh')).toBe('en');
  });

  it('answers the wildcard with the fallback, after what is preferred to it', () => {
    expect(negotiateLocale('*', locales, 'zh')).toBe('zh');
    expect(negotiateLocale('fr, *;q=0.5', locales, 'zh')).toBe('zh');
    expect(negotiateLocale('it, *;q=0.5', locales, 'zh')).toBe('it');
    expect(negotiateLocale('*;q=0.5, it;q=0.1', locales, 'zh')).toBe('zh');
  });

  it('reads at most 64 preferences', () => {
    const many = `${Array.from({ length: 64 }, (_, index) => `x${index}`).join(',')},it`;

    expect(negotiateLocale(many, locales, 'en')).toBe('en');
    expect(negotiateLocale(`${Array.from({ length: 63 }, (_, index) => `x${index}`).join(',')},it`, locales, 'en')).toBe('it');
  });
});

describe('matchLocale', () => {
  const locales = ['en', 'pt-BR', 'pt-PT', 'zh'];

  it.each([['en', 'en'], ['EN', 'en'], ['pt-pt', 'pt-PT'], ['pt_PT', 'pt-PT']])('gives the locale written as %s, without case', (tag, locale) => {
    expect(matchLocale(tag, locales)).toBe(locale);
  });

  it.each([['en-GB', 'en'], ['pt', 'pt-BR'], ['pt-AO', 'pt-BR'], ['zh-Hant-TW', 'zh']])('gives the first locale of the language of %s', (tag, locale) => {
    expect(matchLocale(tag, locales)).toBe(locale);
  });

  it.each([
    ['zh-TW', ['en', 'zh-Hans', 'zh-Hant'], 'zh-Hant'],
    ['zh_HK', ['en', 'zh-CN', 'zh-TW'], 'zh-TW'],
    ['zh-Hant-TW', ['zh-Hans', 'zh-Hant'], 'zh-Hant'],
    ['zh-SG', ['zh-Hant', 'zh_Hans'], 'zh_Hans'],
    ['zh', ['zh-Hant', 'zh-Hans'], 'zh-Hans'],
    ['sr-Latn-RS', ['sr-Cyrl', 'sr-Latn'], 'sr-Latn'],
    ['az-Cyrl-AZ', ['az-Latn', 'az-Cyrl'], 'az-Cyrl'],
    ['zh-Arab', ['zh-Hans', 'zh-Hant'], 'zh-Hans'],
    ['zh-!!', ['zh-Hant', 'zh-Hans'], 'zh-Hant']
  ])('gives, for %s among %j, the locale of its language in its script, else the first', (tag, offered, locale) => {
    expect(matchLocale(tag, offered)).toBe(locale);
  });

  it.each([['nb-NO', 'no'], ['no', 'nb'], ['iw-IL', 'he'], ['he', 'iw'], ['in-ID', 'id'], ['tl', 'fil'], ['ji', 'yi']])('reads %s and %s as one language', (tag, locale) => {
    expect(matchLocale(tag, ['en', locale])).toBe(locale);
  });

  it.each(['fr', 'e', ''])('gives nothing for %j, whose language none is in', tag => {
    expect(matchLocale(tag, locales)).toBeUndefined();
  });
});
