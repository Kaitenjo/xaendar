import { getTextDirection, matchLocale } from '@xaendar/common';
import type { CompiledCatalog } from '../../types/compiled-catalog.type';
import type { I18nCatalogs } from '../../types/i18n-catalogs.type';
import type { StartI18nOptions } from '../../types/start-i18n-options.type';
import { SERVER } from '../build-flags/build-flags.utils';
import { LOADED_CATALOGS } from '../loaded-catalogs/loaded-catalogs.utils';
import { chooseLocale, detectLocale, detectPageLocale, setLocaleProject } from '../locale/locale.utils';

/**
 * Registers the locales of an application holding every language in one bundle, and starts it in the one of the user: the
 * locale of the options, else the `lang` of the document, else the language of the browser, chosen among the ones of the
 * application (the one written the same, else the first one of its language, else the source locale). From then on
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
 * @param options - The locale to start in, if the application knows it.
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
   * Loads the catalog of a locale.
   *
   * @param locale - The locale, one of the application.
   * @returns A promise resolving once it is loaded, `undefined` when there is nothing to load.
   */
  const load = (locale: string): Promise<void> | undefined => {
    if (LOADED_CATALOGS.has(locale) || !Object.hasOwn(locales, locale)) {
      return undefined;
    }

    // Without prototype: an id is any name, `constructor` too
    return locales[locale]().then(({ default: catalog }) => void LOADED_CATALOGS.set(locale, Object.assign(Object.create(null) as Record<string, never>, catalog) as CompiledCatalog));
  };

  const change = async (tag: string | undefined): Promise<void> => {
    const locale = tag === undefined ? negotiate(detectLocale(page)) : matchLocale(tag, available);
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

  await change(options?.locale === undefined ? undefined : negotiate(options.locale));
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
