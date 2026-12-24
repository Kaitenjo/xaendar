import { CustomElement, WebComponent } from '@xaendar/core';
import { fromEvent } from '@xaendar/core/signals';

/**
 * Signals following the browser while the component is in the page: no listener to remove by hand.
 */
@WebComponent({
  selector: 'ex-signal-events',
  styleUrl: './events.css',
  templateUrl: './events.xd.component.html'
})
export class SignalEventsComponent extends CustomElement {
  /**
   * The width of the window, 0 on the server, which has none.
   */
  public readonly width = fromEvent(() => window, 'resize', () => globalThis.innerWidth ?? 0);
  /**
   * Whether the browser is online, told by two events.
   */
  public readonly online = fromEvent(() => window, ['online', 'offline'], () => globalThis.navigator?.onLine ?? true);
  /**
   * The last key pressed anywhere in the page, `undefined` until the first one.
   */
  public readonly lastKey = fromEvent(() => window, 'keydown');
}
