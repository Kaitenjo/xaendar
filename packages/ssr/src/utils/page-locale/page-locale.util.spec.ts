import { describe, expect, it } from 'vitest';
import { toPageLocale } from './page-locale.util';

describe('toPageLocale', () => {
  it('gives the tag in its canonical form, and fails one that is not a language tag, naming it', () => {
    expect(toPageLocale('pt-br')).toBe('pt-BR');
    for (const locale of ['', 'it IT', '../it']) {
      expect(() => toPageLocale(locale)).toThrow(new RangeError(`The locale "${locale}" of the page is not a language tag (a BCP 47 tag, such as "it" or "pt-BR"): choose it among the ones of the application, with negotiateLocale of @xaendar/common`));
    }
  });
});
