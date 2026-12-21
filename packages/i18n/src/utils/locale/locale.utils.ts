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
 * Tells the locale of the environment: the `lang` of the document, else the language of the browser, else English.
 */
function detect(): string {
  const document = (globalThis as { document?: Document }).document;
  const navigator = (globalThis as { navigator?: Navigator }).navigator;
  return canonicalize(document?.documentElement.lang) ?? canonicalize(navigator?.language) ?? FALLBACK_LOCALE;
}

/**
 * The locale of the application, a BCP 47 tag in its canonical case (`'it'`, `'en-GB'`), as a read-only signal.
 *
 * Until {@link setLocale} gives one it is the `lang` of the document, else the language of the browser, else `'en'`,
 * read when first used, never when the module is loaded. The formatters read it unless they are given a `locale`.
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
