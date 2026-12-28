import { describe, expect, it } from 'vitest';
import { resolveLocaleBuild, toBasePath } from './locale-build.utils';

describe('toBasePath', () => {
  it.each([
    [undefined, '/'], ['', '/'], ['/', '/'], ['./', '/'], ['app/', '/'], ['/app', '/app/'], ['/app/', '/app/'],
    ['https://cdn.example.com/app/', '/app/'], ['http://cdn.example.com', '/'], ['https://cdn.example.com/a/b', '/a/b/'], ['https://', '/']
  ])('reads %j as the path %j', (base, path) => {
    expect(toBasePath(base)).toBe(path);
  });
});

describe('resolveLocaleBuild', () => {
  it('gives the canonical tag, the direction and the base of the build', () => {
    expect(resolveLocaleBuild('pt-br', '/pt-BR/')).toEqual({
      html: { lang: 'pt-BR', dir: 'ltr', base: '/pt-BR/' },
      flag: { locale: 'pt-BR', dir: 'ltr', base: '/pt-BR/' }
    });
    expect(resolveLocaleBuild('ar', '/app/ar/').flag).toEqual({ locale: 'ar', dir: 'rtl', base: '/app/ar/' });
  });

  it('writes no <base> at the root, the default of a page', () => {
    expect(resolveLocaleBuild('it', undefined)).toEqual({ html: { lang: 'it', dir: 'ltr', base: undefined }, flag: { locale: 'it', dir: 'ltr', base: '/' } });
  });

  it.each(['', 'not_a_tag', 'e'])('rejects %j, which is no language tag', locale => {
    expect(() => resolveLocaleBuild(locale, '/')).toThrow(`The i18n option of the plugin has the locale "${locale}", which is not a language tag`);
  });
});
