import { _getComponentRuntime } from '@xaendar/core';
import { signal, type Signal } from '@xaendar/reactivity';
import type { NoArgsFunction } from '@xaendar/types';
import { setWaitingPageReader } from '../../dom/server-custom-element-registry/server-custom-element-registry';
import type { PageContext } from '../../types/page-context.type';
import type { PageStorage } from '../../types/page-storage.type';
import type { ServerRuntime } from '../../types/server-runtime.type';

/**
 * The key of `globalThis` holding the function that gives the locale of the page being rendered, which `locale` of
 * `@xaendar/i18n` reads: neither package depends on the other.
 */
const PAGE_LOCALE = Symbol.for('xaendar.locale');

/**
 * What keeps the page rendered across the `await`s of its code, once something needs it (see {@link keepPages}):
 * `undefined` before, and on a runtime without `AsyncLocalStorage`.
 */
let storage: PageStorage | undefined;

/**
 * Whether {@link storage} was asked for.
 */
let asked = false;

/**
 * The locale of the page whose code runs, for the `computed`s of the modules, which the pages share: reading it with the
 * locale, one keeps its value while the pages are in the same locale and is computed again for a page in another one.
 * Created by the first page or `computed` needing it, not with the module: `loadSignals()` may run after its import.
 */
let current: Signal<string | undefined> | undefined;

// From the start, not from the first page given a locale: a `computed` read before it would never follow the pages
Object.defineProperty(globalThis, PAGE_LOCALE, { configurable: true, writable: true, value: readPageLocale });

/**
 * Renders a page: everything the rendering runs knows its page, also after an `await` once a page has a locale or waits
 * for an element (see {@link keepPages}), the pages rendered at the same time each its own.
 *
 * @param page - What the code of the page knows of it.
 * @param render - Renders the page.
 * @returns What the rendering returns.
 */
export function runInPage<Result>(page: PageContext, render: NoArgsFunction<Result>): Result {
  setWaitingPageReader(readWaitingPage);
  if (page.locale !== undefined) {
    keepPages();
  }

  return storage ? storage.run(page, render) : render();
}

/**
 * Keeps, from the next page on, the page of the code running after an `await`: the applications needing it nowhere pay
 * nothing for it.
 *
 * N.B. Deliberate: `node:async_hooks` is asked for with `process.getBuiltinModule`, never imported, since a bundle of the
 * browser may hold this package and another runtime may lack it. There only the code the renderer runs synchronously
 * knows its page.
 */
function keepPages(): void {
  if (!asked) {
    asked = true;
    const { process } = globalThis as { process?: { getBuiltinModule?: (id: string) => { AsyncLocalStorage: new () => PageStorage } | undefined } };
    const hooks = process?.getBuiltinModule?.('node:async_hooks');
    storage = hooks && new hooks.AsyncLocalStorage();
  }
}

/**
 * Gives the page whose code is running.
 *
 * @returns The page, `undefined` for code out of any page or whose page is not known.
 */
function readPage(): PageContext | undefined {
  return storage?.getStore() ?? (_getComponentRuntime() as Partial<ServerRuntime>).context;
}

/**
 * Gives the locale of the page whose code is running (see {@link PAGE_LOCALE}), tracked.
 *
 * @returns The locale, `undefined` outside of a page and for one given none.
 */
function readPageLocale(): string | undefined {
  // Set again: after an `await`, the code of another page may have run since
  return _setCurrentLocale(readPage()?.locale)();
}

/**
 * Tells the `computed`s of the modules which locale the code about to run reads (see {@link current}).
 *
 * @param locale - The locale of its page, if any.
 * @returns The signal holding it.
 */
export function _setCurrentLocale(locale: string | undefined): Signal<string | undefined> {
  current ??= signal<string | undefined>(undefined);
  current.set(locale);
  return current;
}

/**
 * Gives the page whose code waits for an element (see `ServerCustomElementRegistry.whenDefined`). The first code calling
 * it with no page known, such as a component past an `await`, has the next pages kept.
 *
 * @returns The page, `undefined` when none is known.
 */
function readWaitingPage(): PageContext | undefined {
  const page = readPage();
  page || keepPages();
  return page;
}
