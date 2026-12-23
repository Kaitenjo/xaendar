import { getTextDirection } from '../text-direction/text-direction.utils';
import type { LocaleHtmlOptions } from '../locale-html/locale-html.utils';

/**
 * What a build in one locale is told at build time, the value of `__XAENDAR_I18N__` of the code it builds.
 */
export type LocaleBuildFlag = {
  /**
   * The locale of the build, in its canonical form (`pt-BR`): the one `@xaendar/i18n` takes as `locale()` when `setLocale`
   * gave none.
   */
  readonly locale: string;
  /**
   * The direction of its text.
   */
  readonly dir: 'ltr' | 'rtl';
  /**
   * The path the build is served from (`/it/`), the one of the `<base href>` its pages carry: `@xaendar/ssr` gives it
   * to the router of each page rendered on the server.
   */
  readonly base: string;
};

/**
 * Gives the path an application is served from, from the `base` of the configuration of Vite: its path, with a slash at
 * the end (`/app/` for `/app` and for `https://cdn.example.com/app/`); the root for a relative base (`./`, empty),
 * which names no path.
 *
 * @param base - The `base` of the configuration, `undefined` when it has none.
 * @returns The path, starting and ending with a slash.
 */
export function toBasePath(base: string | undefined): string {
  const path = base !== undefined && /^https?:\/\//.test(base) ? URL.parse(base)?.pathname : base;
  if (path === undefined || !path.startsWith('/')) {
    return '/';
  }

  return path.endsWith('/') ? path : `${path}/`;
}

/**
 * Works out what the build of one locale writes: the page's `lang`, `dir` and `<base>`, and the flag of the code.
 *
 * @param locale - The locale of the build, `locale` of the `i18n` option of the plugin.
 * @param base - The `base` of the configuration of Vite, if any.
 * @returns The options of the page (a `<base>` only below the root, which is the default of a page) and the flag.
 * @throws When the locale is not a valid language tag.
 */
export function resolveLocaleBuild(locale: string, base: string | undefined): { readonly html: LocaleHtmlOptions, readonly flag: LocaleBuildFlag } {
  let tag: string | undefined;
  try {
    tag = Intl.getCanonicalLocales(locale)[0];
  } catch {
    tag = undefined;
  }

  if (tag === undefined) {
    throw new Error(`The i18n option of the plugin has the locale "${locale}", which is not a language tag (a BCP 47 tag, such as "it" or "pt-BR")`);
  }

  const dir = getTextDirection(tag);
  const path = toBasePath(base);
  return {
    html: { lang: tag, dir, base: path === '/' ? undefined : path },
    flag: { locale: tag, dir, base: path }
  };
}
