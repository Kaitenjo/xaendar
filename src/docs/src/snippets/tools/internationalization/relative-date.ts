import { CustomElement, type InputSignal, Property, WebComponent } from '@xaendar/core';
import { signal } from '@xaendar/reactivity';

@WebComponent({
  selector: 'post-date',
  templateUrl: './post-date.xd.component.html'
})
export class PostDateComponent extends CustomElement {
  /**
   * When the post was written.
   */
  @Property.required()
  public accessor date!: InputSignal<Date>;

  /**
   * The current time, read again every minute.
   */
  public readonly now = signal(Date.now());

  /**
   * The interval reading the time.
   */
  private _timer: ReturnType<typeof setInterval> | undefined;

  public afterRender(): void {
    this._timer = setInterval(() => this.now.set(Date.now()), 60_000);
  }

  public onDestroy(): void {
    clearInterval(this._timer);
  }
}
