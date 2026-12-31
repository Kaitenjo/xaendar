import { _DEV_MODE } from '@xaendar/core';
import { membersOf } from '@xaendar/internals/dom';
import { AnimationEnd } from '../../models/animation-end/animation-end.model';
import type { AnimationTimes } from '../../types/animation-times.type';
import type { Entry } from '../../types/entry.type';
import type { LeavingElement } from '../../types/leaving-element.type';

/**
 * The times of an element running no animation, or no transition.
 */
const NO_TIMES: AnimationTimes = Object.freeze({ duration: 0, end: 0, names: new Set<string>(), animates: false });

/**
 * How many elements animated before the next microtask have the animations of their class read as soon as it is applied
 * (see {@link readsAtOnce}): the ones after them are read together, once the code changing the DOM is done.
 */
const SYNC_READS = 16;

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
 * How many elements were animated since the last microtask (see {@link readsAtOnce}).
 */
let animated = 0;

/**
 * The elements entering or leaving whose animations are not read yet, in the order they were animated.
 */
let waitingElements = new Array<Element>();

/**
 * What each element of {@link waitingElements} does with its animations once they are read, at the same index.
 */
let waitingReads = new Array<(times: AnimationTimes) => void>();

/**
 * The elements waiting to be given the classes of their leave again (see {@link restartLeaves}).
 */
let waitingLeaves = new Array<LeavingElement>();

/**
 * The entries of the elements still entering, which the leave of the element ends (see {@link playClasses}).
 */
const ENTERING = new WeakMap<Element, Entry>();

/**
 * The elements given the classes of their leave: they never come back, and keep them whatever else ends on them (see
 * {@link removeClasses}).
 */
const LEAVING = new WeakSet<Element>();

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
 * Applies CSS classes to an element leaving the DOM and waits for the animations and the transitions they run on the
 * element itself. The ones it was still entering with go first: written later in the stylesheet, they would win over the
 * ones of the leave.
 *
 * @param element - The element.
 * @param classes - The classes.
 * @returns A promise settling once they end, or once they are read for one of the elements read together (see
 *   {@link readsAtOnce}) running none; nothing when the element, read at once, runs none.
 */
export function playClasses(element: Element, classes: readonly string[]): Promise<void> | undefined {
  const entry = ENTERING.get(element);
  removeClasses(element, entry?.classes ?? []);
  LEAVING.add(element);
  membersOf(element).classList.add(...classes);
  const atOnce = readsAtOnce();
  if (entry?.animates) {
    waitingLeaves.push({ element, classes });
    atOnce && restartLeaves();
  }

  if (!atOnce) {
    return new Promise<void>(resolve => readLater(element, times => times.end === 0 ? resolve() : AnimationEnd.wait(element, times, resolve)));
  }

  const times = readAnimationTimes(element);
  return times.end === 0 ? undefined : new Promise<void>(resolve => AnimationEnd.wait(element, times, resolve));
}

/**
 * Gives the elements waiting (see {@link waitingLeaves}) the classes of their leave again, once the browser has computed
 * their styles without: a transition starts from there. In the change of style ending an animation of the entry, Chromium
 * and Firefox start none for the property it animated, and WebKit cancels the one it starts.
 *
 * N.B. Deliberate, to save time: the styles of all of them are computed together, by reading one. Do not read each one.
 */
function restartLeaves(): void {
  const leaves = waitingLeaves;
  if (!leaves.length) {
    return;
  }

  waitingLeaves = [];
  for (const { element, classes } of leaves) {
    membersOf(element).classList.remove(...classes);
  }

  void getComputedStyle(leaves[0].element).opacity;
  for (const { element, classes } of leaves) {
    membersOf(element).classList.add(...classes);
  }
}

/**
 * Applies to an element entering the DOM the CSS classes animating its entry, removed once the animations and the
 * transitions they run on the element end, at once when they run none. An element read with others (see
 * {@link readsAtOnce}) keeps them until then.
 *
 * @param element - The element.
 * @param classes - The classes.
 */
export function enterClasses(element: Element, classes: readonly string[]): void {
  membersOf(element).classList.add(...classes);
  const entry: Entry = { classes, animates: false };
  ENTERING.set(element, entry);
  if (readsAtOnce()) {
    endEntering(element, entry, readAnimationTimes(element));
  } else {
    readLater(element, times => endEntering(element, entry, times));
  }
}

/**
 * Removes the classes of an animation over from an element, unless the element is leaving: the ones its leave has too,
 * as the duration written among utility classes, would cut it short.
 *
 * @param element - The element.
 * @param classes - The classes.
 */
export function removeClasses(element: Element, classes: readonly string[]): void {
  if (!LEAVING.has(element)) {
    membersOf(element).classList.remove(...classes);
  }
}

/**
 * Tells whether the animations of an element just given its class are read at once: so are the first elements animated
 * before the next microtask, {@link SYNC_READS} of them, so that one running none is done before the code changing the
 * DOM goes on. The ones after them are read together in that microtask (see {@link readLater}).
 *
 * N.B. Deliberate, to save time: reading the animations of an element makes the browser compute the styles at once,
 * after each change of the DOM, and look for them among all the ones of the page: the time of a list grew with the
 * square of its rows, seconds for five hundred of them entering or leaving. Do not read every element as it is animated.
 *
 * @returns `true` to read them at once, `false` to give them to {@link readLater}.
 */
function readsAtOnce(): boolean {
  if (animated === 0) {
    queueMicrotask(readWaiting);
  }

  return animated++ < SYNC_READS;
}

/**
 * Reads the animations of an element with the ones of the others waiting, in the microtask {@link readsAtOnce} queued.
 *
 * @param element - The element.
 * @param read - Called with the animations and transitions of the element.
 */
function readLater(element: Element, read: (times: AnimationTimes) => void): void {
  waitingElements.push(element);
  waitingReads.push(read);
}

/**
 * Reads the animations of the elements waiting, then gives each one its own: the microtask {@link readsAtOnce} queues.
 * All of them are read before any is given, since a class or an element removed between two reads would have the styles
 * computed again.
 */
function readWaiting(): void {
  animated = 0;
  if (!waitingElements.length) {
    return;
  }

  const elements = waitingElements;
  const reads = waitingReads;
  // New lists, so that the room of a large render is given back
  waitingElements = [];
  waitingReads = [];
  restartLeaves();
  const times = readAllTimes(elements);
  for (let i = 0; i < elements.length; i++) {
    reads[i](times[i]);
  }
}

/**
 * Removes the classes an element entered with once its animations and transitions end, at once when it runs none.
 *
 * @param element - The element.
 * @param entry - The entry.
 * @param times - The animations and transitions of the element.
 */
function endEntering(element: Element, entry: Entry, times: AnimationTimes): void {
  entry.animates = times.animates;
  const end = (): void => {
    ENTERING.delete(element);
    removeClasses(element, entry.classes);
  };
  times.end === 0 ? end() : AnimationEnd.wait(element, times, end);
}

/**
 * Reads how long the CSS animations and transitions of an element run: the ones the browser runs (`getAnimations`),
 * where it makes them animations (`CSSAnimation`, `CSSTransition`), so that a transition only declared, whose property
 * did not change, counts for nothing; else the ones its computed style declares.
 *
 * N.B. Deliberate, to save weight: the computed style is read in development alone, for the DOM of the tests (happy-dom).
 * Every browser lists the animations: a build for production leaves that code out.
 *
 * @param element - The element.
 * @returns The longest run, the time the last one ends at, both `0` when it runs none, and the names of the ones that run.
 */
export function readAnimationTimes(element: Element): AnimationTimes {
  return _DEV_MODE && !listsAnimations(element) ? readDeclaredTimes(element) : readRunningTimes(membersOf(element).getAnimations());
}

/**
 * Tells whether the browser lists the CSS animations and transitions an element runs.
 *
 * @param element - The element.
 * @returns `false` when only its computed style tells them.
 */
function listsAnimations(element: Element): boolean {
  return typeof CSSTransition === 'function' && typeof membersOf(element).getAnimations === 'function';
}

/**
 * Reads how long the CSS animations and transitions of several elements run, as {@link readAnimationTimes} does for one.
 *
 * N.B. Deliberate, to save time: the animations are asked once to the document or to the shadow root holding the
 * elements, and not to each element, which has the browser go through all the ones of the page each time.
 *
 * @param elements - The elements.
 * @returns The times of each element, at the same index.
 */
function readAllTimes(elements: readonly Element[]): AnimationTimes[] {
  if (_DEV_MODE && !listsAnimations(elements[0])) {
    return elements.map(readDeclaredTimes);
  }

  const roots = new Set<Node>();
  const running = new Map<Element, Animation[]>();
  return elements.map(element => {
    const root = membersOf(element).getRootNode();
    if (!roots.has(root)) {
      roots.add(root);
      collectAnimations(root as Node & Partial<DocumentOrShadowRoot>, running);
    }

    const animations = running.get(element);
    return animations ? readRunningTimes(animations) : NO_TIMES;
  });
}

/**
 * Adds the animations running in a root to the ones of the elements they animate, leaving out the ones of their
 * pseudo-elements, as `getAnimations` of an element does.
 *
 * @param root - The document, a shadow root, or the top of a tree out of the DOM, which runs none.
 * @param running - The animations of each element.
 */
function collectAnimations(root: Node & Partial<DocumentOrShadowRoot>, running: Map<Element, Animation[]>): void {
  const animations = root.getAnimations?.() ?? [];
  for (let i = 0; i < animations.length; i++) {
    const { target, pseudoElement } = animations[i].effect as KeyframeEffect;
    if (target && !pseudoElement) {
      const own = running.get(target);
      own ? own.push(animations[i]) : running.set(target, [animations[i]]);
    }
  }
}

/**
 * Reads how long the CSS animations and transitions an element runs last, as the browser started them: the animations
 * the code started (`element.animate()`) are left out, and so are the ones ended already.
 *
 * @param animations - The animations of the element (`getAnimations`).
 * @returns The longest run, the time the last one ends at, both `0` when it runs none, and the ones that run, with their
 *   names.
 */
function readRunningTimes(animations: Animation[]): AnimationTimes {
  const names = new Set<string>();
  const running = new Array<Animation>();
  let animates = false;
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
      running.push(animations[i]);
      animates ||= name === animation.animationName;
      duration = Math.max(duration, run);
      end = Math.max(end, ends);
    }
  }

  return { duration, end, names, animations: running, animates };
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
  return { duration: Math.max(animations.duration, transitions.duration), end: Math.max(animations.end, transitions.end), names, animates: animations.end > 0 };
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

  return { duration, end, names: running, animates: false };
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
