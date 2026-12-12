import { CustomElement, HostAttribute, WebComponent } from '@xaendar/core';
import { computed, signal, untracked } from '@xaendar/core/signals';
import { Inject } from '@xaendar/di';
import { I18nService } from '../../core/i18n/i18n.service';
import { PagesService } from '../../core/pages/pages.service';
import { RouterService } from '../../core/router/router.service';
import { findPage, isApiSymbolPath, pageTitle } from '../../core/routes/routes';

/**
 * Renders the page being read: a `@switch` on the page of the path picks its component. The module of a page is loaded
 * before its element is rendered, so the bindings reach its inputs; the previous page stays in place until then. The
 * page of the symbols reads the path it displays from its input, bound to {@link ready}, not to the path of the router,
 * so that it keeps its symbol meanwhile. Pages are not rendered again when the language changes: their texts follow it
 * on their own, and neither is the page of the symbols when another symbol is displayed. In the browser the title of
 * the document names the page displayed, and the page the reader moves to takes the focus. When the module of the page
 * or the texts of the language cannot be loaded (the site was updated since the document was opened, or the reader is
 * offline), the outlet tells it in its own template, which no other module renders, and offers to reload the site.
 */
@WebComponent({
  selector: 'docs-outlet',
  styleUrl: './docs-outlet.xd.component.css',
  templateUrl: './docs-outlet.xd.component.html'
})
export class DocsOutletComponent extends CustomElement {
  /**
   * The texts of the documentation, injected at the first read.
   */
  @Inject(I18nService)
  public accessor i18n!: I18nService;
  /**
   * The modules of the pages, injected at the first read.
   */
  @Inject(PagesService)
  public accessor pages!: PagesService;
  /**
   * The router of the documentation, injected at the first read.
   */
  @Inject(RouterService)
  public accessor router!: RouterService;
  /**
   * The path of the page whose module is loaded and which is displayed, from the first render when it was loaded
   * before the outlet was created (see `PagesService.loadInitialPage`): set in `onInit`, which runs once the outlet is
   * connected, as the services are injected, and before its first render.
   */
  public readonly ready = signal<string | undefined>(undefined);
  /**
   * Whether the module of the page of the current path could not be loaded: the outlet displays an error in place of
   * the page, until a page is displayed.
   */
  public readonly failed = signal(false);
  /**
   * The page displaying the path whose module is loaded, or `load-error`, the path of no page, while a module or the
   * texts of the language cannot be loaded.
   */
  public readonly page = computed(() => this._computePage());
  /**
   * The title of the document while the page whose module is loaded is displayed: '' for the home page, which keeps
   * the title the document of the site gives it, as the server renders it.
   */
  public readonly documentTitle = computed(() => this._computeDocumentTitle());
  /**
   * Lets the outlet take the focus from code, without entering the order of the Tab key: the page the reader moves to
   * receives it, the focus on the link followed being lost when the navigation drawer closes.
   */
  @HostAttribute('tabindex')
  public readonly hostTabIndex = '-1';

  /**
   * The title of the document of the site, kept by the home page: read as the outlet first names a page, in the browser
   * only, before it is replaced.
   */
  private _siteTitle: string | undefined;

  /**
   * Displays the page loaded before the outlet was created, then loads the page of the current path, and displays it,
   * naming it in the title of the document.
   */
  public onInit(): void {
    this.ready.set(this.pages.preloadedPage());
    this.effect(() => {
      const target = this.router.path();
      untracked(() => this._display(target));
    });
    this.effect(() => {
      const title = this.documentTitle();
      if (title !== undefined) {
        this._siteTitle ??= document.title;
        document.title = title || this._siteTitle;
      }
    });
  }

  /**
   * Reloads the site, offered when a module cannot be loaded: the document of the site loads the modules of its last
   * build.
   */
  public reload(): void {
    location.reload();
  }

  /**
   * Loads the module of a page and, unless the reader moved on in the meantime, displays it, or the error telling that
   * it cannot be loaded. The page the reader moved to takes the focus; the one of the location the document was opened
   * at leaves it where it is.
   *
   * @param target - The path of the page.
   */
  private async _display(target: string): Promise<void> {
    let loaded = true;
    try {
      await this.pages.loadPage(target);
    } catch (error) {
      loaded = false;
      console.error(error);
    }

    if (this.router.path() !== target) {
      return;
    }

    // Another page, a page in place of the error, or the error in place of a page
    const changed = loaded ? this.ready() !== target || this.failed() : !this.failed();
    if (loaded) {
      this.ready.set(target);
    }
    this.failed.set(!loaded);
    if (changed && this.router.hasNavigated()) {
      this.focus({ preventScroll: true });
    }
  }

  /**
   * Computes the value of `page`.
   *
   * @returns `load-error` when the module of the page of the current path or the texts of its language cannot be
   * loaded, otherwise the page displaying the path whose module is loaded, `undefined` until the first one is.
   */
  private _computePage(): string | undefined {
    if (this.failed() || this.i18n.failed()) {
      return 'load-error';
    }

    const ready = this.ready();
    return ready === undefined ? undefined : this.pages.pageOf(ready);
  }

  /**
   * Computes the value of `documentTitle`.
   *
   * @returns The title of the page whose module is loaded, of the symbol for the pages of the API reference, or of the
   * not found page, in the current language and followed by the name of the site; '' for the home page, which keeps
   * the title of the site; `undefined` until a page is loaded.
   */
  private _computeDocumentTitle(): string | undefined {
    const ready = this.ready();
    if (ready === undefined || ready === '') {
      return ready;
    }

    const messages = this.i18n.translations();
    const target = findPage(ready);
    let title: string;
    if (target) {
      title = pageTitle(target, messages);
    } else if (isApiSymbolPath(ready)) {
      title = ready.slice(ready.lastIndexOf('/') + 1);
    } else {
      title = messages.pages.notFound.title;
    }
    return `${title} — Xaendar`;
  }
}
