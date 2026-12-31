import { CustomElement, WebComponent } from '@xaendar/core';
import { locale } from '@xaendar/i18n';
import { computed, resource } from '@xaendar/reactivity';

/**
 * The language, computed once for the module.
 */
const greeting = computed(() => locale());

/**
 * Shows the language of the page, read by a value every page shares.
 */
@WebComponent({
  selector: 'tongue-page',
  templateUrl: './tongue-page.xd.component.html'
})
export class TonguePage extends CustomElement {
  /**
   * The value of the module.
   */
  public readonly greeting = greeting;

  /**
   * The language again, once other pages are rendered: the page shows it, then the value of the module once more.
   */
  public readonly later = resource(() => true, async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
    return locale();
  }, { owner: this });
}
