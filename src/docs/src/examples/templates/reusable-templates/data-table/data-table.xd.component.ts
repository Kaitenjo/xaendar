import { CustomElement, WebComponent } from '@xaendar/core';
import { signal } from '@xaendar/core/signals';
import type { Order } from './order.type';

/**
 * Passes to a generic table its rows and its columns: three templates named `column`, whose parameter takes the type
 * of the rows without being written, each one with the header and the alignment of its column.
 */
@WebComponent({
  selector: 'ex-data-table',
  styleUrl: './data-table.css',
  templateUrl: './data-table.xd.component.html'
})
export class DataTableComponent extends CustomElement {
  /**
   * The orders listed by the table.
   */
  public readonly orders = signal<readonly Order[]>([
    { id: 1041, customer: 'Ada', total: 42.5 },
    { id: 1042, customer: 'Linus', total: 18 }
  ]);
  /**
   * The currency the totals are written in, read by the template of a column.
   */
  public readonly currency = signal('€');

  /**
   * Adds an order: the table renders one more row, with a cell per column.
   */
  public addOrder(): void {
    this.orders.update(orders => [...orders, { id: orders[orders.length - 1].id + 1, customer: 'Grace', total: 7.25 }]);
  }

  /**
   * Changes the currency: the cells of the totals read it where the table renders them.
   */
  public toggleCurrency(): void {
    this.currency.update(currency => currency === '€' ? '$' : '€');
  }
}
