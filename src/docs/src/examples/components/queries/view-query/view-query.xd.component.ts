import { CustomElement, Query, WebComponent } from '@xaendar/core';
import type { QuerySignal } from '@xaendar/core/signals';
import { computed, signal } from '@xaendar/core/signals';
import { CounterBadgeComponent } from './counter-badge.xd.component';

/**
 * Follows with two queries the elements of its own template that come and go: a component by its class, and all the
 * matches of a selector. The text field is always there, and needs no query.
 */
@WebComponent({
  selector: 'ex-view-query',
  styleUrl: './view-query.css',
  templateUrl: './view-query.xd.component.html'
})
export class ViewQueryComponent extends CustomElement {
  /**
   * The badge: queried by its class, it is typed as an instance of the component.
   */
  @Query(CounterBadgeComponent)
  public accessor badge!: QuerySignal<CounterBadgeComponent | null>;
  /**
   * Every row of the list, in document order.
   */
  @Query.all('.row')
  public accessor rows!: QuerySignal<HTMLElement[]>;
  /**
   * Whether the badge is shown.
   */
  public readonly counting = signal(true);
  /**
   * The texts of the list.
   */
  public readonly items = signal(['Signals', 'Components']);
  /**
   * What the query sees of the rows.
   */
  public readonly found = computed(() => this._computeFound());

  /**
   * Focuses the text field and selects its content.
   */
  public focusField(): void {
    const field = this._field();
    field.focus();
    field.select();
  }

  /**
   * Shows or removes the badge.
   */
  public toggleBadge(): void {
    this.counting.update(counting => !counting);
  }

  /**
   * Adds the text of the field to the list, and lets the badge count it.
   */
  public add(): void {
    const field = this._field();
    const value = field.value.trim();
    if (value) {
      this.items.update(items => [...items, value]);
      this.badge()?.increment();
      field.value = '';
    }
  }

  /**
   * Finds the text field.
   *
   * @returns The field, which the template always renders.
   */
  private _field(): HTMLInputElement {
    return this.shadowRoot!.querySelector('input')!;
  }

  /**
   * Computes the value of `found`.
   *
   * @returns What the query sees of the rows.
   */
  private _computeFound(): string {
    return this.rows().map(row => row.textContent).join(', ');
  }
}
