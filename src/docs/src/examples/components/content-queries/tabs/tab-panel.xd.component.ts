import { CustomElement, Property, WebComponent, type InputSignal } from '@xaendar/core';
import { signal } from '@xaendar/reactivity';

/**
 * A panel of a tab group: its content is shown only while the group marks it as active.
 */
@WebComponent({
  selector: 'ex-tab-panel',
  templateUrl: './tab-panel.xd.component.html'
})
export class TabPanelComponent extends CustomElement {
  /**
   * The label of the tab.
   */
  @Property('Tab')
  public accessor label!: InputSignal<string>;
  /**
   * Whether the panel is shown. Set by the tab group, which holds the instance.
   */
  public readonly active = signal(false);
}
