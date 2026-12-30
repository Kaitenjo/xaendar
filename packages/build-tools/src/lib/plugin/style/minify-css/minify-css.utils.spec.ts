import { Features } from 'lightningcss';
import type { ResolvedConfig } from 'vite';
import { describe, expect, it } from 'vitest';
import { minifyCss as minifyWith } from './minify-css.utils';

/**
 * Minifies a CSS text for the browsers of the build.
 *
 * @param css - The CSS.
 * @param cssTarget - The browsers.
 * @param lightningcss - The options of the project for Lightning CSS.
 * @returns The minified CSS.
 */
const minifyCss = (css: string, cssTarget?: string[], lightningcss?: ResolvedConfig['css']['lightningcss']): string => minifyWith(css, 'a.css', { build: { cssTarget }, css: { lightningcss } } as unknown as ResolvedConfig);

describe('minifyCss()', () => {
  it('strips whitespace and shortens values', () => {
    expect(minifyCss('.a {\n  color: #ff0000;\n  margin: 0px;\n}\n')).toBe('.a{color:red;margin:0}');
  });

  it('writes the prefixes the browsers of the build need', () => {
    expect(minifyCss('.a { user-select: none }', ['chrome111', 'safari16.4'])).toBe('.a{-webkit-user-select:none;user-select:none}');
    expect(minifyCss('.a { user-select: none }')).toBe('.a{user-select:none}');
  });

  it('leaves what depends on the elements around the component as it is, with the options of the project too', () => {
    const css = ':host{color:light-dark(red,#00f)}.a:dir(rtl){color:red}';

    expect(minifyCss(css, ['chrome111'])).toBe(css);
    expect(minifyCss(`${css}.b{.c &{color:red}}`, ['chrome111'], { exclude: Features.Nesting })).toBe(`${css}.b{.c &{color:red}}`);
  });

  it('throws on invalid CSS', () => {
    expect(() => minifyCss('.a { color: red; } }')).toThrow();
  });
});
