import { describe, expect, it } from 'vitest';
import { isLang } from './lang.utils';

describe('isLang', () => {
  it('accepts the documentation languages', () => {
    expect(isLang('en')).toBe(true);
    expect(isLang('it')).toBe(true);
  });

  it('rejects anything else', () => {
    expect(isLang('fr')).toBe(false);
    expect(isLang(undefined)).toBe(false);
  });
});
