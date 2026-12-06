import type { Output } from '@xaendar/core';
import { CustomElement, Event, Property, Query, WebComponent } from '@xaendar/core';
import type { InputSignal, QuerySignal } from '@xaendar/core/signals';
import { computed } from '@xaendar/core/signals';
import { Inject } from '@xaendar/di';
import { I18nService } from '../../core/i18n/i18n.service';
import type { Lang } from '../../core/router/route-hash.utils';
import { LANGS } from '../../core/router/route-hash.utils';
import { RouterService } from '../../core/router/router.service';
import { ThemeService } from '../../core/theme/theme.service';

/**
 * The top bar: logo, search, language and theme switches, the link to the GitHub repository, and the menu
 * button on narrow screens.
 */
@WebComponent({
  selector: 'docs-topbar',
  styleUrl: './docs-topbar.xd.component.css',
  templateUrl: './docs-topbar.xd.component.html'
})
export class DocsTopbarComponent extends CustomElement {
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
   * The color theme of the documentation, injected at the first read.
   */
  @Inject(ThemeService)
  public accessor theme!: ThemeService;
  /**
   * Emitted when the menu button is pressed.
   */
  @Event()
  public accessor menuToggle!: Output;
  /**
   * Whether the navigation the menu button opens is open, which the button tells assistive technologies.
   */
  @Property(false)
  public accessor menuOpen!: InputSignal<boolean>;
  /**
   * The menu button.
   */
  @Query<HTMLButtonElement>('.menu')
  public accessor menuButton!: QuerySignal<HTMLButtonElement | null>;
  /**
   * The languages the reader can switch to.
   */
  public readonly langs = LANGS.map(lang => {
    const retVal: { label: string, value: Lang } = {
      label: lang,
      value: lang
    }
    return retVal
  });
  /**
   * The link to the home page.
   */
  public readonly home = computed(() => this._computeHome());

  /**
   * Asks the application to open or close the navigation.
   */
  public toggleMenu(): void {
    this.menuToggle.dispatch();
  }

  /**
   * Gives the focus to the menu button.
   */
  public focusMenu(): void {
    this.menuButton()?.focus();
  }

  /**
   * Displays the current page in another language.
   *
   * @param target - The language to switch to.
   */
  public switchTo(target: CustomEvent<typeof this.langs[number]>): void {
    this.router.switchLang(target.detail.value);
  }

  /**
   * Computes the value of `home`.
   *
   * @returns The link to the home page.
   */
  private _computeHome(): string {
    return this.router.href('', this.router.lang());
  }
}
