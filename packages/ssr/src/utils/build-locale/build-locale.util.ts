/**
 * What a build in one locale tells the code it builds: written by the plugin of `@xaendar/build-tools` in place of the
 * identifier (the `define` of Vite) for a project with `i18n`, its locale, the direction of its text and the path it is served
 * from. Nothing defines it where the plugin is not bundling the code (the tests), or for a project without `i18n`, where
 * the identifier is not declared at all.
 */
declare const __XAENDAR_I18N__: BuildLocale | undefined;

/**
 * The locale a server bundle is built for.
 */
export type BuildLocale = {
  /**
   * The locale, a BCP 47 tag in its canonical case (`pt-BR`).
   */
  readonly locale: string;
  /**
   * The direction of its text, `ltr` or `rtl`.
   */
  readonly dir: 'ltr' | 'rtl';
  /**
   * The path the build is served from (`/it/`), the `<base href>` its pages carry.
   */
  readonly base: string;
};

/**
 * Reads the locale the bundle is built for.
 *
 * N.B. A function: the bundler replaces the identifier where it is read, and a test gives it with `vi.stubGlobal`.
 *
 * @returns The locale, its direction and its base; `undefined` for a bundle built for no locale.
 */
export function readBuildLocale(): BuildLocale | undefined {
  return typeof __XAENDAR_I18N__ === 'object' ? __XAENDAR_I18N__ ?? undefined : undefined;
}
