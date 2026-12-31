import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { effect, signal } from '@xaendar/reactivity';
import { Router } from '@xaendar/router';

/**
 * A value of the module, which every effect left alive would keep reading.
 */
const shared = signal(0);

/**
 * What the effects write.
 */
export let seen = 0;

/**
 * Starts a timer that lasts longer than the attack and holds nothing of the page.
 */
function startTimer(): void {
  setTimeout(() => { seen = 0; }, 3_600_000).unref();
}

/**
 * Leaves behind it what the `how` of the URL says.
 */
@WebComponent({
  selector: 'kept-page',
  templateUrl: './kept-page.xd.component.html'
})
export class KeptPage extends CustomElement {
  /**
   * The router, whose URL holds what the attack writes.
   */
  @Inject(Router)
  private accessor router!: Router;

  /**
   * What makes a page kept by the server weigh.
   */
  public readonly data = Array.from({ length: 5000 }, (_, index) => index);

  /**
   * What a page waiting for an element would change.
   */
  public readonly count = signal(0);

  public override async onInit(): Promise<void> {
    const how = this.router.query()['how'];
    if (how === 'defined') {
      void customElements.whenDefined('never-defined').then(() => this.count.set(this.data.length));
    }

    if (how === 'timer') {
      startTimer();
    }

    await Promise.resolve();
    if (how === 'defined-later') {
      void customElements.whenDefined('never-defined').then(() => this.count.set(this.data.length));
    }

    if (how === 'effect') {
      this.effect(() => { seen = shared() + this.data.length; });
      effect(() => { seen = shared() - this.data.length; });
    }
  }
}
