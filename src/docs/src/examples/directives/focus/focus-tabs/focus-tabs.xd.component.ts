import { CustomElement, WebComponent } from '@xaendar/core';
import { signal } from '@xaendar/core/signals';

/**
 * Tabs reached by a single stop of the Tab key: `@@rovingFocus` moves the focus among them with the arrow keys, and
 * focusing a tab selects it.
 */
@WebComponent({
  selector: 'ex-focus-tabs',
  styleUrl: './focus-tabs.css',
  templateUrl: './focus-tabs.xd.component.html'
})
export class FocusTabsComponent extends CustomElement {
  /**
   * The tabs.
   */
  public readonly tabs = [
    { id: 'overview', label: 'Overview', text: 'What the product does.' },
    { id: 'pricing', label: 'Pricing', text: 'Three plans, billed monthly.' },
    { id: 'reviews', label: 'Reviews', text: '4.8 out of 5, from 312 reviews.' },
    { id: 'support', label: 'Support', text: 'Write to us any day of the week.' }
  ];
  /**
   * The id of the selected tab.
   */
  public readonly selected = signal('overview');

  /**
   * Gives the text of the selected tab.
   *
   * @returns The text of the panel.
   */
  public panelText(): string {
    return this.tabs.find(tab => tab.id === this.selected())!.text;
  }
}
