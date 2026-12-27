import { CustomElement, WebComponent } from '@xaendar/core';
import { computed, signal, writableComputed } from '@xaendar/reactivity';

/**
 * A writable computed signal: the user picks a plan, and the choice stays while the list of plans shown still holds it.
 */
@WebComponent({
  selector: 'ex-computed-writable',
  styleUrl: './writable.css',
  templateUrl: './writable.xd.component.html'
})
export class ComputedWritableComponent extends CustomElement {
  /**
   * Whether only the plans under 20 € are shown.
   */
  public readonly cheapOnly = signal(false);
  /**
   * The plans shown.
   */
  public readonly plans = computed(() => this._computePlans());
  /**
   * The plan selected: the first one shown, or the one the user picked while it is shown.
   */
  public readonly selected = writableComputed<string>(previous => this._computeSelected(previous));
  private readonly _allPlans = [{ name: 'Basic', price: 9 }, { name: 'Team', price: 19 }, { name: 'Business', price: 49 }];

  /**
   * Shows every plan, or only the cheap ones.
   */
  public toggleCheap(): void {
    this.cheapOnly.update(cheapOnly => !cheapOnly);
  }

  /**
   * Computes the value of `plans`.
   *
   * @returns The plans shown.
   */
  private _computePlans(): Array<{ name: string, price: number }> {
    return this.cheapOnly() ? this._allPlans.filter(plan => plan.price < 20) : this._allPlans;
  }

  /**
   * Computes the value of `selected`.
   *
   * @param previous - The plan selected before, picked by the user or derived, `undefined` at first.
   * @returns The previous plan while it is shown, else the first one.
   */
  private _computeSelected(previous: string | undefined): string {
    const plans = this.plans();
    return plans.some(plan => plan.name === previous) ? previous! : plans[0]!.name;
  }
}
