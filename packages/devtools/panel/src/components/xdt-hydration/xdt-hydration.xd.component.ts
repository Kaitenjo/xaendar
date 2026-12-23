import { CustomElement, WebComponent } from '@xaendar/core';
import { computed } from '@xaendar/core/signals';
import { Inject } from '@xaendar/di';
import { PanelStore } from '../../core/panel-store/panel-store';

/**
 * The hydration of the page: the components still waiting for it, and what the HTML of the server did not have as the
 * browser renders it.
 */
@WebComponent({
  selector: 'xdt-hydration',
  styleUrl: './xdt-hydration.xd.component.css',
  templateUrl: './xdt-hydration.xd.component.html'
})
export class XdtHydrationComponent extends CustomElement {
  /**
   * What the panel knows of the application.
   */
  @Inject(PanelStore)
  public accessor store!: PanelStore;
  /**
   * The components showing the HTML of the server, not hydrated.
   */
  public readonly waiting = computed(() => this.store.tree().filter(({ state }) => state === 'hydrating'));

  /**
   * Shows where a component is in the page.
   *
   * @param id - Its identifier, `undefined` for none.
   */
  public highlight(id?: number): void {
    this.store.send({ type: 'highlight', id });
  }
}
