import { _getComponentRuntime } from '@xaendar/core';
import type { NoArgsFunction } from '@xaendar/types';
import type { LocaleStorage } from '../../types/locale-storage.type';
import type { ServerRuntime } from '../../types/server-runtime.type';

/**
 * The key of `globalThis` holding the function that gives the locale of the page being rendered, which `locale` of
 * `@xaendar/i18n` reads: neither package depends on the other.
 */
const PAGE_LOCALE = Symbol.for('xaendar.locale');

/**
 * What keeps the locale of a page across the `await`s of its code, once a page is given one: `undefined` before, and on a
 * runtime without `AsyncLocalStorage`.
 */
let storage: LocaleStorage | undefined;

/**
 * Whether the function of {@link PAGE_LOCALE} is there: installed by the first page given a locale, so that an application
 * giving none pays nothing.
 */
let installed = false;

/**
 * Checks the locale of a page and gives its canonical form.
 *
 * @param locale - The locale, `RenderOptions.locale`.
 * @returns The tag in its canonical case.
 * @throws A `RangeError` for a text that is no language tag.
 */
export function toPageLocale(locale: string): string {
  try {
    return new Intl.Locale(locale).toString();
  } catch {
    throw new RangeError(`The locale "${locale}" of the page is not a language tag (a BCP 47 tag, such as "it" or "pt-BR"): choose it among the ones of the application, with negotiateLocale of @xaendar/common`);
  }
}

/**
 * Renders a page in a locale: everything the rendering runs, also after an `await`, reads it as the one of its page, the
 * pages rendered at the same time each its own.
 *
 * N.B. Deliberate: `node:async_hooks` is asked for with `process.getBuiltinModule`, never imported, since a bundle of the
 * browser may hold this package and another runtime may lack it. There the locale is the one of the runtime of the page
 * (`ServerRuntime.locale`), which only the code the renderer runs synchronously sees.
 *
 * @param locale - The locale, in its canonical form.
 * @param render - Renders the page.
 * @returns What the rendering returns.
 */
export function runInLocale<Result>(locale: string, render: NoArgsFunction<Result>): Result {
  if (!installed) {
    installed = true;
    installPageLocale();
  }

  return storage ? storage.run(locale, render) : render();
}

/**
 * Puts on `globalThis` the function giving the locale of the page being rendered (see {@link PAGE_LOCALE}).
 */
function installPageLocale(): void {
  const { process } = globalThis as { process?: { getBuiltinModule?: (id: string) => { AsyncLocalStorage: new () => LocaleStorage } | undefined } };
  const hooks = process?.getBuiltinModule?.('node:async_hooks');
  storage = hooks && new hooks.AsyncLocalStorage();
  const read = storage ? () => storage!.getStore() : () => (_getComponentRuntime() as Partial<ServerRuntime>).locale;
  Object.defineProperty(globalThis, PAGE_LOCALE, { configurable: true, writable: true, value: read });
}
