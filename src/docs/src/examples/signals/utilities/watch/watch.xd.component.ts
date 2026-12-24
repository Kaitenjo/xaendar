import { CustomElement, WebComponent } from '@xaendar/core';
import { signal, watch } from '@xaendar/core/signals';

/**
 * A watch on `price`: its callback receives the new and the previous value, and reads `currency` without tracking it.
 */
@WebComponent({
  selector: 'ex-signal-watch',
  styleUrl: './watch.css',
  templateUrl: './watch.xd.component.html'
})
export class SignalWatchComponent extends CustomElement {
  /**
   * The price: what is watched.
   */
  public readonly price = signal(10);
  /**
   * The currency: read by the callback, never a reason to call it.
   */
  public readonly currency = signal('EUR');
  /**
   * The changes of the price.
   */
  public readonly changes = signal<Array<{ id: number; text: string }>>([]);

  /**
   * Starts the watch, which stops with the component.
   */
  public onInit(): void {
    watch(this.price, (price, previous) => {
      const text = `${previous} → ${price} ${this.currency()}`;
      this.changes.update(changes => [...changes, { id: changes.length, text }]);
    }, { owner: this });
  }

  /**
   * Raises the price: the callback runs.
   */
  public raise(): void {
    this.price.update(price => price + 5);
  }

  /**
   * Switches the currency: the callback does not run.
   */
  public switchCurrency(): void {
    this.currency.update(currency => currency === 'EUR' ? 'USD' : 'EUR');
  }
}
