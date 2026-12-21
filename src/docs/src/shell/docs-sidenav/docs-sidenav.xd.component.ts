import { CustomElement, WebComponent } from '@xaendar/core';
import { computed, signal, untracked } from '@xaendar/core/signals';
import { Inject } from '@xaendar/di';
import { I18nService } from '../../core/i18n/i18n.service';
import { RouterService } from '../../core/router/router.service';
import type { NavGroup, NavSection } from '../../core/routes/routes';
import { NAV } from '../../core/routes/routes';

/**
 * The navigation of the documentation, in columns: the sections, replaced by the entries of the one selected, and
 * the pages of the group opened, in a column of their own on its right.
 * Whenever another page is displayed, its section is selected and its group opened.
 */
@WebComponent({
  selector: 'docs-sidenav',
  styleUrl: './docs-sidenav.xd.component.css',
  templateUrl: './docs-sidenav.xd.component.html'
})
export class DocsSidenavComponent extends CustomElement {
  /**
   * The texts of the documentation, injected at the first read.
   */
  @Inject(I18nService)
  public accessor i18n!: I18nService;
  /**
   * The router of the documentation, injected at the first read.
   */
  @Inject(RouterService)
  public accessor router!: RouterService;
  /**
   * The section whose entries are shown, `null` to show the sections.
   */
  public readonly selected = signal<NavSection | null>(null);
  /**
   * The group whose pages are shown in the second column, `null` when it is closed.
   */
  public readonly opened = signal<NavGroup | null>(null);
  /**
   * The section of the page being read, `undefined` for the pages outside the navigation (the home page).
   */
  public readonly currentSection = computed(() => this._computeCurrentSection());
  /**
   * The group of the page being read, `undefined` when it is not in a group.
   */
  public readonly currentGroup = computed(() => this._computeCurrentGroup());

  /**
   * Selects the section and opens the group of the page being read, at once (the server, which runs no effect, renders
   * them as the browser does), then whenever another page is displayed.
   */
  public onInit(): void {
    this.selected.set(this.currentSection() ?? null);
    this.opened.set(this.currentGroup() ?? null);
    this.effect(() => {
      this.router.navPath();
      const section = this.currentSection();
      const group = this.currentGroup();
      untracked(() => {
        this.selected.set(section ?? null);
        this.opened.set(group ?? null);
      });
    });
  }

  /**
   * Shows the entries of a section in place of the sections, moving the focus to the button going back: the button
   * of the section, which had it, is removed.
   *
   * @param section - The section.
   */
  public select(section: NavSection): void {
    this.selected.set(section);
    this.opened.set(null);
    this._focusOnceRendered('.back');
  }

  /**
   * Goes back to the sections, moving the focus to the button of the section left, as the button going back is removed.
   */
  public back(): void {
    const section = this.selected();
    this.selected.set(null);
    this.opened.set(null);
    if (section) {
      this._focusOnceRendered(`[data-section="${section.key}"]`);
    }
  }

  /**
   * Opens the pages of a group in the second column, or closes them if they are already open.
   *
   * @param item - The group.
   */
  public toggle(item: NavGroup): void {
    this.opened.update(opened => opened === item ? null : item);
  }

  /**
   * Closes the column of the pages of the group, moving the focus to the button of the group, as the button closing the
   * column is removed.
   */
  public close(): void {
    const group = this.opened();
    this.opened.set(null);
    if (group) {
      this._focusOnceRendered(`[data-group="${group.group}"]`);
    }
  }

  /**
   * Moves the focus to a button once the template rendered the change just made, which its effects do in a microtask.
   * Removing the element holding the focus would leave it to the body, and the next Tab would start from the top of the
   * page.
   *
   * @param selector - The selector of the button, in the shadow root.
   */
  private _focusOnceRendered(selector: string): void {
    queueMicrotask(() => this.shadowRoot?.querySelector<HTMLElement>(selector)?.focus());
  }

  /**
   * Computes the value of `currentSection`.
   *
   * @returns The section listing the page being read.
   */
  private _computeCurrentSection(): NavSection | undefined {
    const current = this.router.navPath();
    return NAV.find(section => section.items.some(item => item.page?.path === current || item.pages?.some(page => page.path === current)));
  }

  /**
   * Computes the value of `currentGroup`.
   *
   * @returns The group listing the page being read.
   */
  private _computeCurrentGroup(): NavGroup | undefined {
    const current = this.router.navPath();
    return this.currentSection()?.items.find((item): item is NavGroup => !!item.pages?.some(page => page.path === current));
  }
}
