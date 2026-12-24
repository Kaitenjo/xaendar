import { CustomElement, Property, WebComponent, type InputSignal } from '@xaendar/core';

/**
 * A panel loaded on demand: its file name keeps it out of the components registered at startup.
 */
@WebComponent({
  selector: 'ex-lazy-panel',
  styleUrl: './lazy-loading.css',
  templateUrl: './lazy-panel.xd.component.html'
})
export class LazyPanelComponent extends CustomElement {
  /**
   * A number bound by the parent.
   */
  @Property(0)
  public accessor count!: InputSignal<number>;
  /**
   * A label bound by the parent.
   */
  @Property('default')
  public accessor label!: InputSignal<string>;
}
