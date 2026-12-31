import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { computed, signal, writableComputed } from '@xaendar/reactivity';
import { Router } from '@xaendar/router';

/**
 * A list as long as the data of a user, where each row tells whether it is the one selected.
 */
@WebComponent({
  selector: 'long-page',
  templateUrl: './long-page.xd.component.html'
})
export class LongPage extends CustomElement {
  /**
   * The router, whose URL holds what the attack writes.
   */
  @Inject(Router)
  private accessor router!: Router;

  /**
   * The row selected, counted from the last one: a list looked at from its start finds it after all the others.
   */
  public readonly selected = signal(0);

  /**
   * The rows, as many as the URL says.
   */
  public readonly rows = writableComputed(() => {
    const length = Number(this.router.query()['n'] ?? 0);
    return Array.from({ length }, (_, id) => ({ id, isSelected: computed(() => length - 1 - this.selected() === id) }));
  });

  /**
   * How many rows are selected, one.
   */
  public readonly chosen = computed(() => this.rows().filter(({ isSelected }) => isSelected()).length);

  /**
   * The total of the first rows, each one adding its own to the one before: the first changes with the selection.
   */
  public readonly total = computed(() => {
    let total: () => number = this.selected;
    for (const _ of this.rows().slice(0, 1500)) {
      const before = total;
      total = computed(() => before() + 1);
    }

    return total;
  });

  /**
   * Selects the row before.
   */
  public next(): void {
    this.selected.set(this.selected() + 1);
  }
}
