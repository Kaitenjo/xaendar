import { splitClasses } from '@xaendar/internals';
import { membersOf } from '@xaendar/internals/dom';
import type { ElementAnimation } from '../../types/element-animation.type';
import type { MotionSource } from '../../types/motion-source.type';
import { enterClasses, playClasses, prefersReducedMotion } from '../css-animation/css-animation.utils';

/**
 * Tells whether an element is not to be animated: the user asked the system to reduce the motion, and the element is
 * not told to ignore it.
 *
 * N.B. Deliberate, to save memory: the setting of the system is read first, so that the input telling to ignore it is
 * read only when the system asks to reduce the motion, almost never. Reading an input creates its signal: read at every
 * start, it cost each animated element a signal for a value almost no template binds. Do not read the input first.
 *
 * @param motion - What tells whether the element ignores the setting of the system.
 * @returns `true` when the motion is to be reduced for the element.
 */
export function reducesMotion(motion: MotionSource): boolean {
  return prefersReducedMotion() && !motion.ignoreReducedMotion();
}

/**
 * Animates an element entering the DOM (see `enter` of `AnimationDirective`): applies the classes, removed once the CSS
 * animations or transitions they run on the element end, or gives the element to the function. Nothing runs without an
 * animation, nor when the user asked the system to reduce the motion, unless told to ignore it.
 *
 * On the server, which has no computed style, the classes are only written into the HTML, so that the browser runs its
 * animation as it loads the page: the hydration finds them on the element, which does not start the animation again, and
 * only waits for its end to remove them, at once when the motion is to be reduced. The server cannot run a function: the
 * hydration runs it.
 *
 * @param element - The element.
 * @param animation - The classes, separated by spaces, or the function animating the element.
 * @param motion - What tells whether the element is animated even when the motion is to be reduced.
 */
export function enterElement(element: HTMLElement, animation: ElementAnimation, motion: MotionSource): void {
  if (!animation) {
    return;
  }

  const onServer = typeof getComputedStyle !== 'function';
  if (typeof animation === 'function') {
    if (!onServer && !reducesMotion(motion)) {
      animation(element);
    }

    return;
  }

  const classes = splitClasses(animation) ?? [];
  if (onServer) {
    membersOf(element).classList.add(...classes);
  } else if (reducesMotion(motion)) {
    // The classes the server wrote, if any, go: the animation they run since the page loaded is cut short
    membersOf(element).classList.remove(...classes);
  } else {
    // Applying again the classes the server wrote restarts nothing: the animation running since the page loaded is waited for
    enterClasses(element, classes);
  }
}

/**
 * Animates an element leaving the DOM (see `leave` of `AnimationDirective`): makes it inert, so that it takes no focus nor click and
 * the screen readers skip it, then applies the classes, waiting for the CSS animations or transitions they run on the
 * element, or gives the element to the function, waiting for its promise. It leaves at once without an animation, and
 * when the user asked the system to reduce the motion, unless told to ignore it.
 *
 * @param element - The element.
 * @param animation - The classes, separated by spaces, or the function animating the element.
 * @param motion - What tells whether the element is animated even when the motion is to be reduced.
 * @returns A promise settling once the element can be removed, nothing to remove it at once.
 */
export function leaveElement(element: HTMLElement, animation: ElementAnimation, motion: MotionSource): Promise<void> | undefined {
  membersOf(element).setAttribute('inert', '');
  if (reducesMotion(motion)) {
    return undefined;
  }

  if (typeof animation === 'function') {
    const running = animation(element);
    return running ? running.then(() => undefined) : undefined;
  }

  const classes = splitClasses(animation);
  return classes && playClasses(element, classes);
}
