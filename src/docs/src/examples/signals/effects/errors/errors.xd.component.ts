import { CustomElement, HostListener, WebComponent } from '@xaendar/core';
import { signal } from '@xaendar/reactivity';

/**
 * Errors thrown by an effect: on the first run they reach the caller and the effect is gone;
 * on a later run they are uncaught, and the effect keeps reacting.
 */
@WebComponent({
  selector: 'ex-effect-errors',
  styleUrl: './errors.css',
  templateUrl: './errors.xd.component.html'
})
export class EffectErrorsComponent extends CustomElement {
  /**
   * The dependency of the effect: odd values make it throw.
   */
  public readonly value = signal(0);
  /**
   * What happened, in order.
   */
  public readonly log = signal<Array<{ id: number; text: string }>>([]);
  /**
   * Whether the effect reacting to `value` was created.
   */
  public readonly created = signal(false);

  /**
   * Reports the errors that escape the effect: they reach the global error handler.
   */
  @HostListener('window:error')
  public onUncaughtError(event: ErrorEvent): void {
    if (String(event.message).includes('odd value')) {
      // Marks the error as handled, so that the browser does not log it
      event.preventDefault();
      this._write(`uncaught: ${event.message}`);
    }
  };

  /**
   * Creates an effect that throws on its first run: this.effect() itself throws, and returns no disposer.
   */
  public failOnFirstRun(): void {
    try {
      this.effect(() => {
        this.value();
        throw new Error('failed on the first run');
      });
    } catch (error) {
      this._write(`this.effect() threw: ${(error as Error).message}`);
    }
  }

  /**
   * Creates an effect that throws on odd values only.
   */
  public create(): void {
    this.effect(() => {
      const value = this.value();
      if (value % 2 === 1) {
        throw new Error(`odd value ${value}`);
      }
      this._write(`run with value ${value}`);
    });
    this.created.set(true);
  }

  /**
   * Changes the value.
   */
  public increment(): void {
    this.value.update(value => value + 1);
  }

  /**
   * Appends a line to the log.
   *
   * @param text - The line.
   */
  private _write(text: string): void {
    this.log.update(log => [...log, { id: log.length, text }]);
  }
}
