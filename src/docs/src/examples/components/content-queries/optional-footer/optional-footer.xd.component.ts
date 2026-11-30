import { CustomElement, WebComponent } from '@xaendar/core';
import { signal } from '@xaendar/core/signals';

/**
 * Two panels, one with a footer and one without, and a button adding a footer to the second.
 */
@WebComponent({
  selector: 'ex-optional-footer',
  styleUrl: './optional-footer.css',
  templateUrl: './optional-footer.xd.component.html'
})
export class OptionalFooterComponent extends CustomElement {
  /**
   * Whether the second panel has a footer.
   */
  public readonly withFooter = signal(false);

  /**
   * Adds the footer of the second panel, or removes it.
   */
  public toggle(): void {
    this.withFooter.update(withFooter => !withFooter);
  }
}
