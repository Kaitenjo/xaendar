import { isApiSymbolPath } from '../routes/routes';

/**
 * Loads the module of each page on demand. In the browser the root of the document creates it and an initializer of
 * the bootstrap loads the page of the current path (`provideInitializer`); the entry of the server creates it, loads
 * the page and gives it to the root of every document (`provideRoot`). The outlet injects it.
 */
export class PagesService {
  /**
   * The module of every page, loaded on demand: a page brings along the components and directives its template
   * imports, and nothing else. The switch button is left out: the top bar imports it.
   */
  private readonly _pageModules = import.meta.glob(['../../pages/**/*.xd.component.ts', '!../../pages/components/switch-button/**']);
  /**
   * The page displaying every symbol of the API reference: it reads the symbol from the path.
   */
  private readonly _apiSymbolPage = 'reference/api-symbol';
  /**
   * The path whose page was loaded before the outlet was created (see {@link loadInitialPage}), `undefined` when none
   * was.
   */
  private _preloaded: string | undefined;

  /**
   * Finds the page displaying a path.
   *
   * @param target - The path, `''` for the home page.
   * @returns The path of the page, the path itself for every page but the ones of the symbols of the API reference.
   */
  public pageOf(target: string): string {
    return isApiSymbolPath(target) ? this._apiSymbolPage : target;
  }

  /**
   * Loads the module of the page displaying a path: a path with no page is the not found page, loaded on demand like
   * the others.
   *
   * @param target - The path, `''` for the home page.
   * @returns A promise resolved once the module is loaded.
   */
  public async loadPage(target: string): Promise<void> {
    await (this._findPageLoader(target) ?? this._findPageLoader('not-found'))?.();
  }

  /**
   * Loads the page of the current path before the outlet is created, which then displays it from its first render. The
   * server, which runs no effect, would otherwise render the `@default` of the outlet; the browser, adopting the HTML of
   * the server, would find another block there.
   *
   * @param target - The current path.
   * @returns A promise resolved once the module of the page is loaded.
   */
  public async loadInitialPage(target: string): Promise<void> {
    await this.loadPage(target);
    this._preloaded = target;
  }

  /**
   * Tells which page was loaded before the outlet was created.
   *
   * @returns The path of the page, `undefined` when {@link loadInitialPage} has not loaded one.
   */
  public preloadedPage(): string | undefined {
    return this._preloaded;
  }

  /**
   * Finds the loader of the module of a page.
   *
   * @param target - The path of the page, `''` for the home page.
   * @returns The loader, `undefined` if no page has that path.
   */
  private _findPageLoader(target: string): (() => Promise<unknown>) | undefined {
    const folder = target === '' ? 'home' : this.pageOf(target);
    return this._pageModules[`../../pages/${folder}/${folder.slice(folder.lastIndexOf('/') + 1)}.xd.component.ts`];
  }
}
