import { CustomElement, WebComponent } from '@xaendar/core';
import { computed, signal, untracked } from '@xaendar/core/signals';
import { Inject } from '@xaendar/di';
import { PagesService } from '../../core/pages/pages.service';
import { RouterService } from '../../core/router/router.service';

/**
 * Renders the page being read: a `@switch` on the page of the path picks its component. The module of a page is loaded
 * before its element is rendered, so the bindings reach its inputs; the previous page stays in place until then. The
 * page of the symbols reads the path it displays from its input, bound to {@link ready}, not to the path of the router,
 * so that it keeps its symbol meanwhile. Pages are not rendered again when the language changes: their texts follow it
 * on their own, and neither is the page of the symbols when another symbol is displayed.
 */
@WebComponent({
  selector: 'docs-outlet',
  templateUrl: './docs-outlet.xd.component.html'
})
export class DocsOutletComponent extends CustomElement {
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
   * The page displaying the path whose module is loaded.
   */
  public readonly page = computed(() => this._computePage());

  /**
   * Displays the page loaded before the outlet was created, then loads the page of the current path, and displays it.
   */
  public onInit(): void {
    this.ready.set(this.pages.preloadedPage());
    this.effect(() => {
      const target = this.router.path();
      untracked(() => this._display(target));
    });
  }

  /**
   * Loads the module of a page and, unless the reader moved on in the meantime, displays it.
   *
   * @param target - The path of the page.
   */
  private async _display(target: string): Promise<void> {
    await this.pages.loadPage(target);
    if (this.router.path() === target) {
      this.ready.set(target);
    }
  }

  /**
   * Computes the value of `page`.
   *
   * @returns The page displaying the path whose module is loaded, `undefined` until the first one is.
   */
  private _computePage(): string | undefined {
    const ready = this.ready();
    return ready === undefined ? undefined : this.pages.pageOf(ready);
  }
}
