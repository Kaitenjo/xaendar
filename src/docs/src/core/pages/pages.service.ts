import { findPage, isApiSymbolPath } from '../routes/routes';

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
   * The page shown for the paths no page displays.
   */
  private readonly _notFoundPage = 'not-found';
  /**
   * The path whose page was loaded before the outlet was created (see {@link loadInitialPage}), `undefined` when none
   * was.
   */
  private _preloaded: string | undefined;

  /**
   * Finds the page displaying a path: the only mapping from paths to pages, which the outlet renders and whose module
   * {@link loadPage} loads. The folder of a page is not a path: `home`, `not-found` or `reference/api-symbol` display
   * the not found page, as every path the routes do not know.
   *
   * @param target - The path, `''` for the home page.
   * @returns The path of the page: the path itself for the pages of the routes, `reference/api-symbol` for the ones of
   * the symbols of the API reference, `not-found` for any other path.
   */
  public pageOf(target: string): string {
    if (isApiSymbolPath(target)) {
      return this._apiSymbolPage;
    }

    return findPage(target) ? target : this._notFoundPage;
  }

  /**
   * Loads the module of the page displaying a path (see {@link pageOf}): a path with no page loads the not found page,
   * on demand like the others.
   *
   * @param target - The path, `''` for the home page.
   * @returns A promise resolved once the module is loaded.
   */
  public async loadPage(target: string): Promise<void> {
    await this._findPageLoader(target)();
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
   * Finds the loader of the module of the page displaying a path, in the folder of the page (see {@link pageOf}).
   *
   * @param target - The path, `''` for the home page.
   * @returns The loader.
   */
  private _findPageLoader(target: string): () => Promise<unknown> {
    const folder = this.pageOf(target) || 'home';
    return this._pageModules[`../../pages/${folder}/${folder.slice(folder.lastIndexOf('/') + 1)}.xd.component.ts`];
  }
}
