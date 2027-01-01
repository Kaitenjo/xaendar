import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { computed, resource, signal, watch } from '@xaendar/reactivity';
import { Router } from '@xaendar/router';

/**
 * Fails where the `at` of the URL says.
 */
@WebComponent({
  selector: 'failing-page',
  templateUrl: './failing-page.xd.component.html'
})
export class FailingPage extends CustomElement {
  /**
   * The router, whose URL holds what the attack writes.
   */
  @Inject(Router)
  private accessor router!: Router;

  /**
   * Where the page fails.
   */
  public readonly at = computed(() => this.router.query()['at'] ?? '');

  /**
   * Changed to rerun what reads it.
   */
  public readonly count = signal(0);

  /**
   * Keeps the page open while the timers fire.
   */
  public readonly late = resource(() => true, () => new Promise<string>(resolve => setTimeout(resolve, 60, 'late')), { owner: this });

  public override onInit(): void {
    const at = this.at();
    if (at === 'init') {
      this.fail();
    }

    if (at === 'effect') {
      this.effect(() => this.count() > 0 ? this.fail() : undefined);
    }

    if (at === 'watch') {
      watch(this.count, () => { this.fail(); }, { owner: this });
    }

    if (at === 'timer') {
      setTimeout(() => this.fail(), 5);
    }

    setTimeout(() => this.count.set(1), 5);
  }

  /**
   * Throws.
   *
   * @returns Never.
   */
  public fail(): string {
    throw new Error(`Failing in ${this.at()}`);
  }
}
