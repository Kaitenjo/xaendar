import { computed, signal } from '@xaendar/core/signals';

/**
 * The locale used when nothing tells another: the document has no `lang` and the runtime no language.
 */
const FALLBACK_LOCALE = 'en';

/**
 * The locale `setLocale` gave, `undefined` until then.
 */
const chosen = /* @__PURE__ */ signal<string | undefined>(undefined);

/**
 * Gives the canonical form of a BCP 47 language tag.
 *
 * @param tag - The tag, `'it'`, `'en-gb'`, `'zh-Hant-TW'`.
 * @returns The tag in its canonical case (`'en-GB'`), or `undefined` for an empty tag or one that is no language tag.
 */
function canonicalize(tag: string | undefined): string | undefined {
  try {
    return tag ? Intl.getCanonicalLocales(tag)[0] : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The locale of a build in one locale (`xd build` of a project with `i18n` in its `xaendar.json`, `xd start --locale`),
 * written by the plugin of `@xaendar/build-tools` in place of the identifier (the `define` of Vite), with its direction
 * and the path it is served from: the object the build was given. Nothing defines it elsewhere (the tests, a build of Vite
 * alone), where the identifier is not declared at all.
 */
declare const __XAENDAR_I18N__: { readonly locale: string } | undefined;

/**
 * Tells the locale of the environment: the one of the build when it is made for one locale (the page says it with its
 * `lang`, but the server renders no document), else the `lang` of the document, else the language of the browser, else
 * English.
 */
function detect(): string {
  const document = (globalThis as { document?: Document }).document;
  const navigator = (globalThis as { navigator?: Navigator }).navigator;
  const built = typeof __XAENDAR_I18N__ === 'object' ? __XAENDAR_I18N__?.locale : undefined;
  return canonicalize(built) ?? canonicalize(document?.documentElement.lang) ?? canonicalize(navigator?.language) ?? FALLBACK_LOCALE;
}

/**
 * The locale of the application, a BCP 47 tag in its canonical case (`'it'`, `'en-GB'`), as a read-only signal.
 *
 * Until {@link setLocale} gives one it is the locale of the build when the application is built for one (the plugin of
 * `@xaendar/build-tools` with its `i18n` option: the same on the server, which has no document, and in the browser, whose
 * page has it as `lang`), else the `lang` of the document, else the language of the browser, else `'en'`, read when first
 * used, never when the module is loaded. The formatters read it unless they are given a `locale`.
 *
 * @example
 * ```ts
 * effect(() => console.log(locale())); // 'en'
 * setLocale('it'); // logs 'it'
 * ```
 */
export const locale = /* @__PURE__ */ computed(() => chosen() ?? detect());

/**
 * Changes the locale of the application, which the bindings reading {@link locale}, and the formatters without a
 * `locale` of their own, follow.
 *
 * @param tag - A BCP 47 language tag (`'it'`, `'en-gb'`), or `undefined` to go back to the locale of the environment.
 * @throws A `RangeError` for a tag that is no language tag.
 */
export function setLocale(tag: string | undefined): void {
  if (tag === undefined) {
    chosen.set(undefined);
    return;
  }

  const canonical = canonicalize(tag);
  if (!canonical) {
    throw new RangeError(`setLocale: "${tag}" is not a language tag`);
  }

  chosen.set(canonical);
}
