import { AnimationEnd } from '../../models/animation-end/animation-end.model';
import type { AnimationTimes } from '../../types/animation-times.type';

/**
 * The times of an element running no animation, or no transition.
 */
const NO_TIMES: AnimationTimes = Object.freeze({ duration: 0, end: 0, names: new Set<string>() });

/**
 * How many elements entering before the next microtask have the animations of their class read as soon as it is applied
 * (see {@link enterClass}): the ones after them are read together, once the code rendering them is done.
 */
const SYNC_ENTERS = 16;

/**
 * The `matchMedia` the list of {@link reducedMotion} was asked to: another one, as the one a test or a polyfill sets,
 * is asked again.
 */
let reducedMotionSource: typeof matchMedia | undefined;

/**
 * The media query list telling whether the motion is to be reduced, which follows the setting of the system by itself.
 *
 * N.B. Deliberate, to save time and memory: asked once, instead of at each element entering or leaving, which created
 * a list for each of them and parsed the query each time. Do not call `matchMedia` per element.
 */
let reducedMotion: MediaQueryList | undefined;

/**
 * How many elements entered since the last microtask (see {@link enterClass}).
 */
let entered = 0;

/**
 * The elements entering whose animations are not read yet, in the order they entered.
 */
let enteringElements = new Array<Element>();

/**
 * The class each element of {@link enteringElements} entered with, at the same index.
 */
let enteringClasses = new Array<string>();

/**
 * Tells whether the user asked the system to reduce the motion of the interfaces (`prefers-reduced-motion: reduce`).
 *
 * @returns `true` when the motion is to be reduced.
 */
export function prefersReducedMotion(): boolean {
  if (typeof matchMedia !== 'function') {
    return false;
  }

  if (reducedMotionSource !== matchMedia) {
    reducedMotionSource = matchMedia;
    reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  }

  return (reducedMotion as MediaQueryList).matches;
}

/**
 * Applies a CSS class to an element and waits for the animations and the transitions it runs then: the ones of the
 * element itself, not of its descendants.
 *
 * @param element - The element.
 * @param className - The class.
 * @returns A promise settling once they end, or their time has passed (see `AnimationEnd`); nothing when the element
 *   runs none.
 */
export function playClass(element: Element, className: string): Promise<void> | undefined {
  element.classList.add(className);
  const times = readAnimationTimes(element);
  if (times.end === 0) {
    return undefined;
  }

  return new Promise<void>(resolve => new AnimationEnd(element, times, resolve));
}

/**
 * Applies to an element entering the DOM the CSS class animating its entry, removed once the animations and the
 * transitions the class runs on the element end, at once when it runs none.
 *
 * The first elements entering before the next microtask, {@link SYNC_ENTERS} of them, have their animations read as
 * soon as the class is applied, so that a class running none is gone before the code rendering the element goes on. The
 * ones after them are read together in that microtask, once the code rendering them is done: until then they keep
 * their class.
 *
 * N.B. Deliberate, to save time: reading the computed style of an element just inserted makes the browser compute the
 * styles at once, and build the boxes of the children of its parent, which takes a time growing with their number: a
 * list of ten thousand rows entering took a hundred times the time of one of a thousand. Read together, after the
 * render, the styles are computed once. Do not read the style of every element as it enters.
 *
 * @param element - The element.
 * @param className - The class.
 */
export function enterClass(element: Element, className: string): void {
  element.classList.add(className);
  if (entered === 0) {
    queueMicrotask(settleEntering);
  }

  if (entered++ < SYNC_ENTERS) {
    endEntering(element, className, readAnimationTimes(element));
  } else {
    enteringElements.push(element);
    enteringClasses.push(className);
  }
}

/**
 * Reads the animations of the elements that entered since the last microtask and are not read yet, then waits for
 * their end, or removes their class: the microtask {@link enterClass} queues. Every style is read before any class is
 * removed, since a class removed between two reads would have the styles computed again.
 */
function settleEntering(): void {
  entered = 0;
  if (!enteringElements.length) {
    return;
  }

  const elements = enteringElements;
  const classes = enteringClasses;
  // New lists, so that the room of a large render is given back
  enteringElements = [];
  enteringClasses = [];
  const times = elements.map(readAnimationTimes);
  for (let i = 0; i < elements.length; i++) {
    endEntering(elements[i], classes[i], times[i]);
  }
}

/**
 * Removes the class an element entered with once its animations and transitions end, at once when it runs none.
 *
 * @param element - The element.
 * @param className - The class.
 * @param times - The animations and transitions of the element.
 */
function endEntering(element: Element, className: string, times: AnimationTimes): void {
  if (times.end === 0) {
    element.classList.remove(className);
  } else {
    AnimationEnd.wait(element, times, () => element.classList.remove(className));
  }
}

/**
 * Reads how long the CSS animations and transitions of an element run: the ones the browser runs (`getAnimations`),
 * where it makes them animations (`CSSAnimation`, `CSSTransition`), so that a transition only declared, whose property
 * did not change, counts for nothing; else (a DOM of tests) the ones its computed style declares.
 *
 * @param element - The element.
 * @returns The longest run, the time the last one ends at, both `0` when it runs none, and the names of the ones that run.
 */
export function readAnimationTimes(element: Element): AnimationTimes {
  return typeof CSSTransition === 'function' && typeof element.getAnimations === 'function'
    ? readRunningTimes(element.getAnimations())
    : readDeclaredTimes(element);
}

/**
 * Reads how long the CSS animations and transitions an element runs last, as the browser started them: the animations
 * the code started (`element.animate()`) are left out, and so are the ones ended already.
 *
 * @param animations - The animations of the element (`getAnimations`).
 * @returns The longest run, the time the last one ends at, both `0` when it runs none, and the names of the ones that run.
 */
function readRunningTimes(animations: Animation[]): AnimationTimes {
  const names = new Set<string>();
  let duration = 0;
  let end = 0;
  for (let i = 0; i < animations.length; i++) {
    const animation = animations[i] as Partial<CSSAnimation & CSSTransition>;
    const name = animation.animationName ?? animation.transitionProperty;
    if (name === undefined) {
      continue;
    }

    const timing = animation.effect!.getComputedTiming();
    // An infinite animation counts as one iteration, as in the computed style
    const active = Number(timing.activeDuration);
    const run = Number.isFinite(active) ? active : Number(timing.duration);
    const ends = Number(timing.delay) + run - Number(timing.localTime ?? 0);
    if (run > 0 && ends > 0) {
      names.add(name);
      duration = Math.max(duration, run);
      end = Math.max(end, ends);
    }
  }

  return { duration, end, names };
}

/**
 * Reads from the computed style of an element how long the CSS animations and transitions it declares run.
 *
 * @param element - The element.
 * @returns The longest run, the time the last one ends at, both `0` when it runs none, and the names of the ones that run.
 */
function readDeclaredTimes(element: Element): AnimationTimes {
  const style = getComputedStyle(element);
  const animations = style.animationName === 'none' || !style.animationName
    ? NO_TIMES
    : readTimes(style.animationName, style.animationDuration, style.animationDelay, style.animationIterationCount);
  const transitions = style.transitionProperty === 'none'
    ? NO_TIMES
    : readTimes(style.transitionProperty || 'all', style.transitionDuration, style.transitionDelay, '1');
  const names = animations.names.size === 0
    ? transitions.names
    : transitions.names.size === 0 ? animations.names : new Set([...animations.names, ...transitions.names]);
  return { duration: Math.max(animations.duration, transitions.duration), end: Math.max(animations.end, transitions.end), names };
}

/**
 * Reads the times of the animations, or of the transitions, of a computed style: one per name, the lists of their
 * durations, delays and iteration counts repeated as CSS does to match the number of names.
 *
 * @param names - The names of the animations (`animation-name`), or the properties of the transitions
 *   (`transition-property`).
 * @param durations - The durations (`0.3s, 150ms`).
 * @param delays - The delays.
 * @param iterations - The iteration counts, `1` for the transitions, which run once. `infinite` counts as one.
 * @returns The longest run, the time the last one ends at, and the names of the ones that run: a negative delay starts
 *   one into its run, and one starting past its end runs none of it.
 */
function readTimes(names: string, durations: string, delays: string, iterations: string): AnimationTimes {
  const nameList = names.split(',');
  const count = nameList.length;
  const running = new Set<string>();
  const durationList = (durations || '0s').split(',');
  const delayList = (delays || '0s').split(',');
  const iterationList = (iterations || '1').split(',');
  let duration = 0;
  let end = 0;
  for (let i = 0; i < count; i++) {
    const iterationCount = Number.parseFloat(iterationList[i % iterationList.length]);
    const run = toMilliseconds(durationList[i % durationList.length]) * (Number.isFinite(iterationCount) ? iterationCount : 1);
    // A negative delay starts the animation that far into its run: it ends sooner, or has ended already
    const ends = run + toMilliseconds(delayList[i % delayList.length]);
    if (run > 0 && ends > 0) {
      running.add(nameList[i].trim());
      duration = Math.max(duration, run);
      end = Math.max(end, ends);
    }
  }

  return { duration, end, names: running };
}

/**
 * Converts a CSS time into milliseconds.
 *
 * @param time - The time, in seconds (`0.3s`) or in milliseconds (`300ms`).
 * @returns The milliseconds, `0` for a time that is not one.
 */
function toMilliseconds(time: string): number {
  const value = Number.parseFloat(time);
  if (!Number.isFinite(value)) {
    return 0;
  }

  return time.trim().endsWith('ms') ? value : value * 1000;
}
