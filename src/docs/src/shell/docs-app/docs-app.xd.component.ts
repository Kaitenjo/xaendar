import { CustomElement, HostListener, Query, WebComponent } from '@xaendar/core';
import type { QuerySignal } from '@xaendar/core/signals';
import { signal, untracked } from '@xaendar/core/signals';
import { Inject } from '@xaendar/di';
import { RouterService } from '../../core/router/router.service';
import type { DocsTopbarComponent } from '../docs-topbar/docs-topbar.xd.component';

/**
 * The root of the documentation: top bar, navigation and the page being read.
 */
@WebComponent({
  selector: 'docs-app',
  styleUrl: './docs-app.xd.component.css',
  templateUrl: './docs-app.xd.component.html'
})
export class DocsAppComponent extends CustomElement {
  /**
   * The router of the documentation, injected at the first read.
   */
  @Inject(RouterService)
  public accessor router!: RouterService;
  /**
   * Whether the navigation drawer is open, on narrow screens.
   */
  public readonly navOpen = signal(false);
  /**
   * The top bar, holding the button of the navigation drawer.
   */
  @Query<DocsTopbarComponent>('docs-topbar')
  public accessor topbar!: QuerySignal<DocsTopbarComponent | null>;

  /**
   * Closes the navigation drawer whenever another page is displayed.
   */
  public onInit(): void {
    this.effect(() => {
      this.router.path();
      untracked(() => this.navOpen.set(false));
    });
  }

  /**
   * Opens or closes the navigation drawer.
   */
  public toggleNav(): void {
    this.navOpen.update(open => !open);
  }

  /**
   * Closes the navigation drawer.
   */
  public closeNav(): void {
    this.navOpen.set(false);
  }

  /**
   * Closes the navigation drawer when Escape is pressed while it is open, giving the focus back to its button: the
   * focus may be in the drawer, hidden once closed.
   *
   * @param event - The `keydown` event.
   */
  @HostListener('keydown.escape')
  public onEscape(event: KeyboardEvent): void {
    if (this.navOpen()) {
      event.preventDefault();
      this.navOpen.set(false);
      this.topbar()?.focusMenu();
    }
  }
}