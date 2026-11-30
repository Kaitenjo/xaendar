import { CustomElement, Query, WebComponent } from '@xaendar/core';
import type { QuerySignal } from '@xaendar/core/signals';

/**
 * A panel whose footer bar, with its border and padding, is rendered only when the parent passes a footer: the fallback
 * of a slot could fill the bar, not remove it.
 */
@WebComponent({
  selector: 'ex-optional-footer-panel',
  styleUrl: './optional-footer-panel.css',
  templateUrl: './optional-footer-panel.xd.component.html'
})
export class OptionalFooterPanelComponent extends CustomElement {
  /**
   * The elements of the content going to the footer slot.
   */
  @Query.contentAll('[slot="footer"]')
  public accessor footer!: QuerySignal<HTMLElement[]>;
}
