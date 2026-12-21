import { CustomElement, WebComponent } from '@xaendar/core';
import { signal } from '@xaendar/core/signals';
import { write } from './moved-card.log';

/**
 * A card counting the clicks, logging its hooks and the seconds it ticks while it is in the document.
 */
@WebComponent({
  selector: 'ex-counter-card',
  styleUrl: './counter-card.css',
  templateUrl: './counter-card.xd.component.html'
})
export class CounterCardComponent extends CustomElement {
  /**
   * The clicks counted: kept while the card moves.
   */
  public readonly count = signal(0);
  /**
   * The seconds the card spent in the document.
   */
  public readonly seconds = signal(0);
  /**
   * The interval counting the seconds.
   */
  private _timer = 0;

  /**
   * Logs the first render, and starts counting the seconds.
   */
  public onInit(): void {
    write('onInit');
    this._startTimer();
  }

  /**
   * Adds a click.
   */
  public increment(): void {
    this.count.update(count => count + 1);
  }

  /**
   * Starts the interval counting the seconds.
   */
  private _startTimer(): void {
    this._timer = window.setInterval(() => this.seconds.update(seconds => seconds + 1), 1000);
  }

  /**
   * Stops counting the seconds, as the card leaves the document with the DOM APIs: an interval would keep the card alive
   * if it were never inserted again.
   */
  public onDisconnect(): void {
    write(`onDisconnect, count ${this.count()}`);
    clearInterval(this._timer);
  }

  /**
   * Counts the seconds again, as the card is inserted again.
   */
  public onConnect(): void {
    write(`onConnect, count ${this.count()}`);
    this._startTimer();
  }

  /**
   * Stops counting the seconds, as the framework destroys the card.
   */
  public onDestroy(): void {
    write('onDestroy');
    clearInterval(this._timer);
  }
}
