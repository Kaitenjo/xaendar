import { CustomElement, Event, Property, WebComponent, type Output } from '@xaendar/core';
import type { InputSignal } from '@xaendar/core/signals';
import type { Tone } from '../types/tone.type';

/**
 * A card with a title, which the reader can close.
 *
 * @slot - The content of the card.
 * @slot footer - The actions of the card.
 * @csspart title - The heading of the card.
 * @cssprop {<color>} [--ui-card-color=black] - The colour of the text.
 */
@WebComponent({
  selector: 'ui-card',
  styleUrl: './card.xd.component.css',
  templateUrl: './card.xd.component.html'
})
export class CardComponent extends CustomElement {
  /**
   * The title of the card.
   */
  @Property.required()
  public accessor heading!: InputSignal<string>;

  /**
   * The colour of the card.
   */
  @Property<InputSignal<Tone>>('neutral')
  public accessor tone!: InputSignal<Tone>;

  /** Whether the card can be closed. */
  @Property(false)
  public accessor closable!: InputSignal<boolean>;

  /** The reader closed the card: the detail is its title. */
  @Event()
  public accessor closed!: Output<string>;

  /**
   * Closes the card.
   *
   * @param reason - Why it is closed.
   */
  public close(reason?: string): void {
    this.closed.dispatch(reason ?? this.heading());
  }
}
