import { CustomElement, WebComponent } from '@xaendar/core';
import { signal } from '@xaendar/reactivity';

/**
 * Disposing an effect twice: the second call does nothing, and `onCleanup` runs once.
 */
@WebComponent({
  selector: 'ex-effect-dispose',
  styleUrl: './dispose.css',
  templateUrl: './dispose.xd.component.html'
})
export class EffectDisposeComponent extends CustomElement {
  /**
   * The dependency of the effect.
   */
  public readonly count = signal(0);
  /**
   * What happened.
   */
  public readonly outcome = signal('');

  /**
   * Creates an effect and disposes it twice.
   */
  public disposeTwice(): void {
    let cleanups = 0;
    const stop = this.effect(() => this.count(), { onCleanup: () => cleanups++ });
    stop();
    stop();
    this.outcome.set(`No error, onCleanup ran ${cleanups} time`);
  }
}
