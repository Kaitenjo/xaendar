import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { locale } from '@xaendar/i18n';
import { Router, switchBase } from '@xaendar/router';

@WebComponent({
  selector: 'language-switch',
  templateUrl: './language-switch.xd.component.html'
})
export class LanguageSwitchComponent extends CustomElement {
  /**
   * The languages of xaendar.json, each with the name it gives itself.
   */
  public readonly languages = [
    { tag: 'en', name: 'English' },
    { tag: 'it', name: 'Italiano' }
  ];

  /**
   * The language shown.
   */
  public readonly locale = locale;

  @Inject(Router)
  public accessor router!: Router;

  /**
   * Shows the same page under the base of another language, in place.
   *
   * @param tag - The language.
   */
  public async choose(tag: string): Promise<void> {
    await switchBase(this.router, tag);
  }
}
