import { getTextDirection, matchLocale } from '@xaendar/common';
import type { CompiledCatalog } from '../../types/compiled-catalog.type';
import type { I18nCatalogs } from '../../types/i18n-catalogs.type';
import type { StartI18nOptions } from '../../types/start-i18n-options.type';
import { SERVER } from '../build-flags/build-flags.utils';
import { LOADED_CATALOGS } from '../loaded-catalogs/loaded-catalogs.utils';
import { chooseLocale, detectPageLocale, setLocaleProject } from '../locale/locale.utils';

/**
 * Registers the locales of an application holding every language in one bundle, and starts it in the one of the user: the
 * locale of the options, else the `lang` of the document, else the languages of the browser, in the order the user prefers
 * them, chosen among the ones of the application (the one written the same, else the first one of its language, else the one
 * the next preference asks for, else the source locale). From then on
 * `locale()` is always one of them, and `setLocale` changes the texts of the page in place, loading a catalog the first
 * time it is needed.
 *
 * Its promise resolves once the catalog of the first locale is loaded: await it before the application is imported, so that
 * it renders its texts, and the ones a module reads when it is loaded, in the right language. In the browser it writes the
 * `lang` and the `dir` of the document too.
 *
 * On the server, which has no document, it loads every catalog: each page reads the one of its own locale
 * (`RenderOptions.locale` of `@xaendar/ssr`).
 *
 * @example
 * ```ts
 * await startI18n(catalogs);
 * await import('./app/root/root.component');
 * ```
 *
 * @param catalogs - The locales of the application, with how the catalog of each is loaded.
 * @param options - The locale to start in, or the ones to choose from, if the application knows them.
 * @returns A promise resolving once the application can render. It rejects when a catalog fails to load; the messages then
 *   show the texts of the code, in the source locale, and `setLocale` tries again.
 */
export async function startI18n({ sourceLocale, locales }: I18nCatalogs, options?: StartI18nOptions): Promise<void> {
  const available = [sourceLocale, ...Object.keys(locales).filter(tag => tag !== sourceLocale)];
  // Read once: from the first change on, the lang of the document is the locale chosen. An application giving the option has a
  // page that does not tell the language of the user: the only one of a build without a server has the lang of the source locale
  const page = options?.locale === undefined ? detectPageLocale() : undefined;
  // The calls changing the locale so far: only the last one does
  let calls = 0;

  const negotiate = (tag: string): string => available.includes(tag) ? tag : matchLocale(tag, available) ?? sourceLocale;

  /**
   * Chooses the locale of the application the first of some preferences asks for.
   *
   * @param tags - The preferences, the first one preferred.
   * @returns The locale, the source one when the application has none of them.
   */
  const choose = (tags: readonly (string | null | undefined)[]): string => {
    for (const tag of tags) {
      const locale = tag ? matchLocale(tag, available) : undefined;
      if (locale !== undefined) {
        return locale;
      }
    }

    return sourceLocale;
  };

  /**
   * Loads the catalog of a locale.
   *
   * @param locale - The locale, one of the application.
   * @returns A promise resolving once it is loaded, `undefined` when there is nothing to load.
   */
  const load = (locale: string): Promise<void> | undefined => {
    if (LOADED_CATALOGS.has(locale) || !Object.hasOwn(locales, locale)) {
      return undefined;
    }

    // Without prototype, since an id is any name, `constructor` too: the object of the module itself, which lives as long as the
    // page and nothing else reads, not a copy keeping every message twice
    return locales[locale]().then(({ default: catalog }) => void LOADED_CATALOGS.set(locale, Object.setPrototypeOf(catalog, null) as CompiledCatalog));
  };

  const change = async (tag: string | undefined): Promise<void> => {
    const locale = tag === undefined ? choose(page === undefined ? getBrowserLanguages() : [page]) : matchLocale(tag, available);
    if (locale === undefined) {
      throw new RangeError(`setLocale: the application has no locale for "${tag}": it has ${available.join(', ')}`);
    }

    const call = ++calls;
    const loading = load(locale);
    if (loading) {
      try {
        await loading;
      } catch (error) {
        if (call === calls) {
          throw error;
        }
      }
    }

    if (call !== calls) {
      return;
    }

    chooseLocale(locale);
    writeDocumentLocale(locale);
  };

  LOADED_CATALOGS.clear();
  // Until a catalog is loaded, and on the server outside of a page, the texts are the ones of the source locale
  chooseLocale(sourceLocale);
  setLocaleProject({ negotiate, change });
  if (SERVER && !getDocument()) {
    await Promise.all(available.map(load));
  }

  const asked = options?.locale;
  await change(asked === undefined ? undefined : choose(typeof asked === 'string' ? [asked] : asked));
}

/**
 * Gives the document of the page.
 *
 * @returns The document, `undefined` on the server.
 */
function getDocument(): Document | undefined {
  return (globalThis as { document?: Document }).document;
}

/**
 * Gives the languages of the user, as the browser tells them to the servers too (`Accept-Language`).
 *
 * @returns The languages, the preferred one first: none where nothing tells them.
 */
function getBrowserLanguages(): readonly string[] {
  return (globalThis as { navigator?: Navigator }).navigator?.languages ?? [];
}

/**
 * Writes the language of the page on its `<html>`, with the direction of its text.
 *
 * @param locale - The locale the page shows.
 */
function writeDocumentLocale(locale: string): void {
  const root = getDocument()?.documentElement;
  if (root) {
    root.lang = locale;
    root.dir = getTextDirection(locale);
  }
}
