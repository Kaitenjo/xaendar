import type { AnimationTimes } from '../../types/animation-times.type';

/**
 * The events telling that a CSS animation or transition of an element ended, or was cancelled.
 */
const END_EVENTS: readonly string[] = ['animationend', 'animationcancel', 'transitionend', 'transitioncancel'];

/**
 * The time, in milliseconds, waited past the end of the CSS animations and transitions of an element before giving up
 * on their events: an animation removed, or one whose events never fire, does not keep the element waiting.
 */
export const END_MARGIN = 100;

/**
 * The time, in milliseconds, an end event may come before the end computed for the last animation and still end it: a
 * frame, the precision the browser runs them with.
 */
const END_TOLERANCE = 16;

/**
 * Waits for the CSS animations and transitions of an element to end: listens to their events on the element itself,
 * passing over the ones of its descendants, which bubble, and settles once the last one ends, one is cancelled, or
 * their time has passed with {@link END_MARGIN}. Only the cancel of an animation or a transition it waits for counts:
 * the class of an entry removed by a leave starting cancels the animation of the entry, not the one of the leave.
 */
export class AnimationEnd {
  /**
   * The element.
   */
  private readonly _element: Element;
  /**
   * The time the last animation or transition of the element ends at, delays included, as `Date.now()` tells it: an end
   * event coming before it ends an animation shorter or starting earlier, which the last one follows.
   */
  private readonly _endsAt: number;
  /**
   * The names of the animations and the properties of the transitions waited for, whose cancel settles the wait.
   */
  private readonly _names: ReadonlySet<string>;
  /**
   * Settles the wait.
   */
  private readonly _resolve: () => void;
  /**
   * The timer settling the wait once the time of the animations has passed.
   */
  private readonly _timer: ReturnType<typeof setTimeout>;

  /**
   * Starts waiting.
   *
   * @param element - The element.
   * @param times - The animations and transitions of the element: the time the last one ends at, from now, delays
   *   included, in milliseconds, and their names.
   * @param resolve - Settles the wait.
   */
  public constructor(element: Element, times: AnimationTimes, resolve: () => void) {
    const end = times.end;
    this._element = element;
    this._endsAt = Date.now() + end;
    this._names = times.names;
    this._resolve = resolve;
    for (let i = 0; i < END_EVENTS.length; i++) {
      element.addEventListener(END_EVENTS[i], this);
    }

    this._timer = setTimeout(() => this.finish(), end + END_MARGIN);
  }

  /**
   * Waits for the CSS animations and transitions of an element to end, then calls a function.
   *
   * @param element - The element.
   * @param times - The animations and transitions of the element.
   * @param done - The function called once they end.
   */
  public static wait(element: Element, times: AnimationTimes, done: () => void): void {
    new AnimationEnd(element, times, done);
  }

  /**
   * Settles the wait on the end of the last animation or transition of the element, or on the cancellation of one.
   *
   * @param event - The event.
   */
  public handleEvent(event: Event): void {
    if (event.target !== this._element) {
      return;
    }

    /*
      The animations and the transitions of different lengths or delays end one by one: the end of one before the time
      of the last one is passed over
    */
    if (event.type.endsWith('cancel') ? this._waitsFor(event) : Date.now() >= this._endsAt - END_TOLERANCE) {
      this.finish();
    }
  }

  /**
   * Tells whether a cancelled animation or transition is one of the ones waited for.
   *
   * @param event - The `animationcancel` or the `transitioncancel`.
   * @returns `true` when the wait counts it.
   */
  private _waitsFor(event: Event): boolean {
    if (event.type === 'animationcancel') {
      return this._names.has((event as AnimationEvent).animationName);
    }

    return this._names.has((event as TransitionEvent).propertyName) || this._names.has('all');
  }

  /**
   * Stops listening and settles the wait.
   */
  public finish(): void {
    clearTimeout(this._timer);
    for (let i = 0; i < END_EVENTS.length; i++) {
      this._element.removeEventListener(END_EVENTS[i], this);
    }

    this._resolve();
  }
}
