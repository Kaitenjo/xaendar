import { computed, signal, type Computed } from '@xaendar/reactivity';
import type { LocaleProject } from '../../types/locale-project.type';
import { SERVER } from '../build-flags/build-flags.utils';

/**
 * The locale used when nothing tells another: the document has no `lang` and the runtime no language.
 */
const FALLBACK_LOCALE = 'en';

/**
 * The locale `setLocale` gave, `undefined` until then.
 */
const chosen = /* @__PURE__ */ signal<string | undefined>(undefined);

/**
 * The key of `globalThis` holding the function that gives the locale of the page the server is rendering, `undefined`
 * outside of one: `@xaendar/ssr` puts it there once a page is given a locale, so that neither package depends on the other.
 */
const PAGE_LOCALE = /* @__PURE__ */ Symbol.for('xaendar.locale');

/**
 * The locales of the application, once `startI18n` registers them: `undefined` until then, and in an application built
 * for one locale or using only the formatters.
 *
 * N.B. Deliberate, for the size of the bundles: `startI18n` gives itself here, so that only an application calling it
 * holds the choice of a locale and the loading of the catalogs. Never import them from here.
 */
let project: LocaleProject | undefined;

/**
 * Registers the locales of the application.
 *
 * @param value - What chooses and changes them.
 */
export function setLocaleProject(value: LocaleProject): void {
  project = value;
}

/**
 * Sets the locale: the signal, and nothing else.
 *
 * @param value - The locale, `undefined` for the one of the environment.
 */
export function chooseLocale(value: string | undefined): void {
  chosen.set(value);
}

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
 * Tells the locale the page is written in: the one of the build when it is made for one locale (the page says it with its
 * `lang`, but the server renders no document), else the `lang` of the document.
 *
 * @returns The locale, `undefined` when neither tells one.
 */
export function detectPageLocale(): string | undefined {
  const document = (globalThis as { document?: Document }).document;
  const built = typeof __XAENDAR_I18N__ === 'object' ? __XAENDAR_I18N__?.locale : undefined;
  return canonicalize(built) ?? canonicalize(document?.documentElement.lang);
}

/**
 * Tells the locale of the environment: the one of the page, else the language of the browser, else English.
 *
 * @returns The locale.
 */
function detectLocale(): string {
  const navigator = (globalThis as { navigator?: Navigator }).navigator;
  return detectPageLocale() ?? canonicalize(navigator?.language) ?? FALLBACK_LOCALE;
}

/**
 * The locale {@link setLocale} gave, else the one of the environment.
 */
const current = /* @__PURE__ */ computed(() => chosen() ?? detectLocale());

/**
 * Gives a signal the locale of the page the server is rendering, if any, read at each call: the pages of a server share
 * the signal, never the locale.
 *
 * N.B. Deliberate: a function of its own around the signal, with its prototype and its node (whatever a call with an
 * argument gives), instead of a computed one: the function of the page is what a `computed` reading the locale follows.
 *
 * @param signal - The signal, read outside of a page.
 * @returns The signal to read.
 */
function withPageLocale(signal: Computed<string>): Computed<string> {
  const read = (...key: []): string => {
    const page = key.length ? undefined : (globalThis as { [PAGE_LOCALE]?: () => string | undefined })[PAGE_LOCALE]?.();
    return page === undefined ? signal(...key) : project ? project.negotiate(page) : page;
  };
  return Object.setPrototypeOf(read, Object.getPrototypeOf(signal));
}

/**
 * The locale of the application, a BCP 47 tag in its canonical case (`'it'`, `'en-GB'`), as a read-only signal.
 *
 * Until {@link setLocale} gives one it is the locale of the build when the application is built for one (the plugin of
 * `@xaendar/build-tools` with its `i18n` option: the same on the server, which has no document, and in the browser, whose
 * page has it as `lang`), else the `lang` of the document, else the language of the browser, else `'en'`, read when first
 * used, never when the module is loaded. The formatters read it unless they are given a `locale`.
 *
 * Once `startI18n` registered the locales of the application, it is always one of them.
 *
 * On the server, the code run for a page given a locale (`RenderOptions.locale` of `@xaendar/ssr`) reads that one, also
 * after an `await`. A `computed` created when a module is loaded, which the pages share, is computed again when the
 * components of a page in another locale read it. The code of a guard, of a title or of a loader running after an `await`
 * reads a function instead: nothing tells the `computed` whose page goes on there.
 *
 * @example
 * ```ts
 * const stop = effect(() => console.log(locale())); // 'en'
 * await setLocale('it'); // logs 'it'
 * stop(); // once the locale need no longer be observed
 * ```
 */
export const locale: Computed<string> = SERVER ? /* @__PURE__ */ withPageLocale(current) : current;

/**
 * Changes the locale of the application, which the bindings reading {@link locale}, and the formatters without a
 * `locale` of their own, follow.
 *
 * Without `startI18n` the locale changes before the promise is returned, which is resolved. With it, the locale is the one
 * of the application the tag asks for (the one written the same, else the first one of its language), and it changes once
 * its catalog is loaded, so that the texts and the formats change together, with the `lang` and the `dir` of the document.
 * Of two calls the last one wins: the promise of the one before resolves, changing nothing. A catalog that fails to load
 * leaves the locale as it is, and calling again tries again.
 *
 * Never called while the server renders: the locale it gives is the one of the module, which every request shares, where the
 * one of a page is its own (`RenderOptions.locale`).
 *
 * @param tag - A BCP 47 language tag (`'it'`, `'en-gb'`), or `undefined` to go back to the locale of the environment: the
 *   `lang` the document had before `startI18n` wrote it, else the language of the browser (with `startI18n`, the first one the
 *   application has). When `startI18n` was given a `locale`, that `lang` does not count.
 * @returns A promise resolving once the locale changed. It rejects with a `RangeError` for a tag that is no language tag, or
 *   that no locale of the application answers, and with the error of the catalog when it fails to load.
 */
export function setLocale(tag: string | undefined): Promise<void> {
  const canonical = canonicalize(tag);
  if (tag !== undefined && !canonical) {
    return Promise.reject(new RangeError(`setLocale: "${tag}" is not a language tag`));
  }

  if (project) {
    return project.change(canonical);
  }

  chosen.set(canonical);
  return Promise.resolve();
}
