import { Features, transform } from 'lightningcss';
import type { ResolvedConfig } from 'vite';
import { toCssTargets } from '../css-targets/css-targets.utils';

/**
 * What Lightning CSS leaves as it is in the stylesheet of a component, whatever the browsers of the build: `light-dark()`
 * and `:dir()` depend on the elements around the component, on their `color-scheme` and their `dir`, and Lightning CSS
 * rewrites them from the rules of the stylesheet alone.
 */
export const KEPT_FEATURES: number = Features.LightDark | Features.DirSelector;

/**
 * Minifies the stylesheet of a component as Vite does the ones of the pages: with Lightning CSS, the options of the
 * project for it and the prefixes the browsers of the build need (`user-select` in Safari).
 *
 * @param css - The CSS to minify.
 * @param filename - Path of the stylesheet, reported by Lightning CSS in its error messages.
 * @param config - The configuration of Vite.
 * @returns The minified CSS.
 * @throws If the CSS cannot be parsed.
 */
export function minifyCss(css: string, filename: string, { build, css: { lightningcss } }: Pick<ResolvedConfig, 'build' | 'css'>): string {
  return transform({
    ...lightningcss,
    targets: toCssTargets(build.cssTarget),
    exclude: (lightningcss?.exclude ?? 0) | KEPT_FEATURES,
    cssModules: undefined,
    visitor: undefined,
    customAtRules: undefined,
    filename,
    code: Buffer.from(css),
    minify: true
  }).code.toString();
}
