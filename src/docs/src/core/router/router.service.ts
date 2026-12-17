import { computed, signal } from '@xaendar/core/signals';
import { inject } from '@xaendar/di';
import { Router, type NavigationOutcome } from '@xaendar/router';
import { isLang, langOf, pagePathOf, type Lang } from '../i18n/lang.utils';
import { navPathOf } from '../routes/routes';

/**
 * The router of the documentation, over the `Router` of `@xaendar/router`: the language and the page read from its
 * path (`/<lang>/<page>`), and the links to the pages. The root of each document creates it, after the router
 * (`provideRoot`); the components inject it.
 */
export class RouterService {
  /**
   * The language the documentation is currently read in: English for the paths of no language.
   */
  public readonly lang = computed(() => this._computeLang());
  /**
   * The path of the page currently displayed, below its language: `''` for the home page.
   */
  public readonly path = computed(() => pagePathOf(this._location() ?? this._router.path()));
  /**
   * The path of the navigation entry of the page currently displayed: the pages of the symbols of the API reference
   * highlight the reference.
   */
  public readonly navPath = computed(() => navPathOf(this.path()));
  /**
   * Key under which the language last chosen by the reader is stored, which the script of `index.html` reads at the
   * root of the site.
   */
  private static readonly _langStorageKey = 'xaendar-docs-lang';
  /**
   * The router of the document.
   */
  private readonly _router = inject(Router);
  /**
   * The path of the document, followed in place of the router's when the router cannot run (see `followLocation`).
   */
  private readonly _location = signal<string | undefined>(undefined);

  /**
   * Follows the path of the document in place of the router, which cannot run in a browser without the Navigation API:
   * the shell then reads the language and the page of the path the server rendered, and each navigation loads its page.
   */
  public followLocation(): void {
    this._location.set(location.pathname);
  }

  /**
   * Builds the path of a page for the router (`to` of `@@routerLink`, `navigate`): its language, then its path.
   *
   * @param target - The path of the page, `''` for the home page.
   * @param targetLang - The language of the page, the current one by default.
   * @returns The path, from the root of the site.
   */
  public pathOf(target: string, targetLang: Lang = this.lang()): string {
    return target ? `/${targetLang}/${target}` : `/${targetLang}`;
  }

  /**
   * Builds the link to a page, from the base of the site.
   *
   * @param target - The path of the page, `''` for the home page.
   * @param targetLang - The language of the page, the current one by default.
   * @returns The `href` of the page.
   */
  public href(target: string, targetLang: Lang = this.lang()): string {
    return this._router.href(this.pathOf(target, targetLang));
  }

  /**
   * Displays a page.
   *
   * @param target - The path of the page, `''` for the home page.
   * @param targetLang - The language of the page, the current one by default.
   * @param scroll - `'preserve'` to keep the reader where they are, as for a switch of language.
   * @returns The outcome of the navigation.
   */
  public navigate(target: string, targetLang: Lang = this.lang(), scroll: 'auto' | 'preserve' = 'auto'): Promise<NavigationOutcome> {
    if (this._location() !== undefined) {
      location.assign(this.href(target, targetLang));
      return Promise.resolve('done');
    }

    return this._router.navigate(this.pathOf(target, targetLang), { scroll });
  }

  /**
   * Displays the current page in another language, where the reader is, and remembers the choice.
   *
   * @param targetLang - The language to switch to.
   * @returns The outcome of the navigation.
   */
  public switchLang(targetLang: Lang): Promise<NavigationOutcome> {
    try {
      localStorage.setItem(RouterService._langStorageKey, targetLang);
    } catch {
      // The choice is still applied, it just won't be remembered
    }

    return this.navigate(this.path(), targetLang, 'preserve');
  }

  /**
   * Computes the value of `lang`.
   *
   * @returns The language of the route, else of the path followed in place of the router.
   */
  private _computeLang(): Lang {
    const followed = this._location();
    return followed === undefined ? langOf(this._router.params()) : langOf({ lang: followed.split('/').find(Boolean) ?? '' });
  }

  /**
   * Reads the language the reader chose last, if any.
   *
   * @returns The language stored, `undefined` without one or when the storage is unavailable.
   */
  public static storedLang(): Lang | undefined {
    try {
      const stored = localStorage.getItem(RouterService._langStorageKey);
      return isLang(stored) ? stored : undefined;
    } catch {
      return undefined;
    }
  }
}
