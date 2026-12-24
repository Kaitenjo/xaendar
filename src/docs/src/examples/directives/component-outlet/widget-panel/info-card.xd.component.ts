import { CustomElement, Property, WebComponent, type InputSignal } from '@xaendar/core';

/**
 * A card informing about something, created by `@@componentOutlet`.
 */
@WebComponent({
  selector: 'ex-info-card',
  styleUrl: './info-card.css',
  templateUrl: './info-card.xd.component.html'
})
export class InfoCardComponent extends CustomElement {
  /**
   * The text of the card.
   */
  @Property('')
  public accessor heading!: InputSignal<string>;
}
