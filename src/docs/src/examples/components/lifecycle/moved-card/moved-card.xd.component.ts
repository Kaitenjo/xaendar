import { CustomElement, Query, WebComponent } from '@xaendar/core';
import type { QuerySignal } from '@xaendar/core/signals';
import { signal } from '@xaendar/core/signals';
import { CounterCardComponent } from './counter-card.xd.component';
import { log } from './moved-card.log';

/**
 * Moves a card between two columns, and takes it out of the document then back, with the DOM APIs: the card is
 * suspended and resumed, never rendered again.
 */
@WebComponent({
  selector: 'ex-moved-card',
  styleUrl: './moved-card.css',
  templateUrl: './moved-card.xd.component.html'
})
export class MovedCardComponent extends CustomElement {
  /**
   * The column on the left, where the card starts.
   */
  @Query.refRequired<HTMLElement>('left')
  public accessor left!: QuerySignal<HTMLElement>;
  /**
   * The column on the right.
   */
  @Query.refRequired<HTMLElement>('right')
  public accessor right!: QuerySignal<HTMLElement>;
  /**
   * The card.
   */
  @Query.required(CounterCardComponent)
  public accessor card!: QuerySignal<CounterCardComponent>;
  /**
   * Whether the card is out of the document.
   */
  public readonly removed = signal(false);
  /**
   * The card while it is out of the document, which the query no longer finds.
   */
  private _removedCard: CounterCardComponent | null = null;

  /**
   * Moves the card into the other column with `append`.
   */
  public move(): void {
    const card = this.card();
    (card.parentElement === this.left() ? this.right() : this.left()).append(card);
  }

  /**
   * Takes the card out of the document with `remove`, or appends it again to the left column.
   */
  public toggle(): void {
    if (this._removedCard) {
      this.left().append(this._removedCard);
      this._removedCard = null;
    } else {
      this._removedCard = this.card();
      this._removedCard.remove();
    }

    this.removed.set(!!this._removedCard);
  }

  /**
   * Clears the log.
   */
  public clear(): void {
    log.set([]);
  }
}
