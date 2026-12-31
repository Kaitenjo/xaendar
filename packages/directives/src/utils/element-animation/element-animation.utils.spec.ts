// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enterElement, leaveElement } from './element-animation.utils';

/**
 * Makes the computed style of every element hold an animation, or a transition, of the given duration, none without
 * one.
 */
function runFor(duration?: string, kind: 'animation' | 'transition' = 'animation'): void {
  const style = !duration ? {} : kind === 'animation' ? { animationName: 'run', animationDuration: duration } : { transitionDuration: duration };
  vi.spyOn(window, 'getComputedStyle').mockReturnValue(style as unknown as CSSStyleDeclaration);
}

/**
 * Makes the system ask, or not, to reduce the motion.
 */
function reduceMotion(reduce: boolean): void {
  vi.stubGlobal('matchMedia', () => ({ matches: reduce }));
}

/**
 * What tells whether an element ignores the reduced motion, as the directive does.
 */
const motion = (ignore: boolean) => ({ ignoreReducedMotion: vi.fn(() => ignore) });

/**
 * The time `Date.now()` gives, moved by the ends of the animations.
 */
let clock = 0;

beforeEach(() => {
  clock = 0;
  vi.spyOn(Date, 'now').mockImplementation(() => clock);
});

/**
 * Dispatches on a target the end of an animation or a transition, which bubbles, as the browsers do, once its time has
 * passed.
 */
function end(target: Element, type: string, elapsedTime: number): void {
  clock = Math.max(clock, elapsedTime * 1000);
  const event = new Event(type, { bubbles: true });
  Object.defineProperty(event, 'elapsedTime', { value: elapsedTime });
  target.dispatchEvent(event);
}

/**
 * Lets the promises settled run their callbacks.
 */
const flush = () => new Promise<void>(resolve => setTimeout(resolve));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('enterElement', () => {
  it('applies the class, and removes it at the end of the animation it runs on the element', async () => {
    reduceMotion(false);
    runFor('0.2s');
    const element = document.createElement('div');

    enterElement(element, 'fade-in', motion(false));
    expect(element.classList.contains('fade-in')).toBe(true);
    end(element, 'animationend', 0.2);
    await flush();

    expect(element.classList.contains('fade-in')).toBe(false);
  });

  it('removes the class at once when the element runs no animation', () => {
    reduceMotion(false);
    runFor();
    const element = document.createElement('div');

    enterElement(element, 'fade-in', motion(false));

    expect(element.className).toBe('');
  });

  it('reads whether the reduced motion is ignored only when the system asks to reduce it', () => {
    runFor('0.2s');
    const [free, reduced] = [motion(false), motion(true)];

    reduceMotion(false);
    enterElement(document.createElement('div'), 'fade-in', free);
    leaveElement(document.createElement('div'), 'fade-out', free);
    expect(free.ignoreReducedMotion).not.toHaveBeenCalled();

    reduceMotion(true);
    enterElement(document.createElement('div'), 'fade-in', reduced);
    leaveElement(document.createElement('div'), 'fade-out', reduced);
    expect(reduced.ignoreReducedMotion).toHaveBeenCalledTimes(2);
  });

  it('gives the element to the function', () => {
    reduceMotion(false);
    const animation = vi.fn();
    const element = document.createElement('div');

    enterElement(element, animation, motion(false));

    expect(animation).toHaveBeenCalledExactlyOnceWith(element);
  });

  it('applies and removes each of the classes of a text, on the server and with the motion reduced too', () => {
    reduceMotion(false);
    runFor('0.2s');
    const [element, reduced] = [document.createElement('div'), document.createElement('div')];

    enterElement(element, ' fade-in\n slow ', motion(false));
    expect(element.className).toBe('fade-in slow');
    element.dispatchEvent(Object.assign(new Event('animationcancel'), { animationName: 'run' }));
    expect(element.className).toBe('');
    enterElement(element, ' ', motion(false));
    expect(element.className).toBe('');

    reduceMotion(true);
    reduced.className = 'fade-in slow other';
    enterElement(reduced, 'fade-in slow', motion(false));
    expect(reduced.className).toBe('other');

    vi.stubGlobal('getComputedStyle', undefined);
    enterElement(element, 'fade-in slow', motion(false));
    expect(element.className).toBe('fade-in slow');
  });

  it('runs nothing without an animation, nor with the motion reduced unless told to ignore it', () => {
    runFor('0.2s');
    const animation = vi.fn();
    const [empty, reduced, ignored] = [document.createElement('div'), document.createElement('div'), document.createElement('div')];

    reduceMotion(false);
    enterElement(empty, '', motion(false));
    reduceMotion(true);
    enterElement(reduced, animation, motion(false));
    enterElement(reduced, 'fade-in', motion(false));
    enterElement(ignored, animation, motion(true));

    expect(empty.className).toBe('');
    expect(reduced.className).toBe('');
    expect(animation).toHaveBeenCalledExactlyOnceWith(ignored);
  });

  it('only writes the class on the server, which has no computed style, and runs no function there', () => {
    vi.stubGlobal('getComputedStyle', undefined);
    const animation = vi.fn();
    const element = document.createElement('div');

    enterElement(element, animation, motion(false));
    enterElement(element, 'fade-in', motion(false));

    expect(animation).not.toHaveBeenCalled();
    expect(element.className).toBe('fade-in');
  });

  it('waits in the hydration for the end of the animation the class of the server runs, without starting it again, then removes it', async () => {
    reduceMotion(false);
    runFor('0.2s');
    const element = document.createElement('div');
    element.className = 'fade-in';
    const add = vi.spyOn(element.classList, 'add');

    enterElement(element, 'fade-in', motion(false));
    await flush();
    expect(element.className).toBe('fade-in');
    end(element, 'animationend', 0.2);
    await flush();

    expect(add).toHaveBeenCalledExactlyOnceWith('fade-in');
    expect(element.className).toBe('');
  });

  it('removes at once in the hydration the class of the server when the motion is to be reduced', () => {
    reduceMotion(true);
    runFor('0.2s');
    const element = document.createElement('div');
    element.className = 'fade-in other';

    enterElement(element, 'fade-in', motion(false));

    expect(element.className).toBe('other');
  });
});

describe('leaveElement', () => {
  it('makes the element inert and applies the class, settling at the end of the transition of the element itself', async () => {
    reduceMotion(false);
    runFor('0.3s', 'transition');
    const element = document.createElement('div');
    const child = element.appendChild(document.createElement('span'));
    const settled = vi.fn();

    leaveElement(element, 'fade-out', motion(false))!.then(settled);
    expect(element.hasAttribute('inert')).toBe(true);
    expect(element.classList.contains('fade-out')).toBe(true);
    end(child, 'transitionend', 0.3);
    await flush();
    expect(settled).not.toHaveBeenCalled();

    end(element, 'transitionend', 0.3);
    await flush();
    expect(settled).toHaveBeenCalledOnce();
  });

  it('animates a form whatever the names of its fields', async () => {
    reduceMotion(false);
    runFor('0.3s', 'transition');
    const form = document.createElement('form');
    for (const name of ['classList', 'addEventListener', 'removeEventListener', 'getRootNode']) {
      Object.defineProperty(form, name, { configurable: true, value: document.createElement('input') });
    }
    const settled = vi.fn();

    leaveElement(form, 'fade-out', motion(false))!.then(settled);
    expect(form.hasAttribute('inert')).toBe(true);
    expect(form.getAttribute('class')).toBe('fade-out');
    end(form, 'transitionend', 0.3);
    await flush();
    expect(settled).toHaveBeenCalledOnce();
  });

  it('applies each of the classes of a text, none for a blank one', () => {
    reduceMotion(false);
    runFor('0.3s', 'transition');
    const [element, blank] = [document.createElement('div'), document.createElement('div')];

    expect(leaveElement(element, 'fade-out slow', motion(false))).toBeInstanceOf(Promise);
    expect(element.className).toBe('fade-out slow');
    expect(leaveElement(blank, ' ', motion(false))).toBeUndefined();
  });

  it('settles at once when the element runs no animation nor transition, or without an animation', () => {
    reduceMotion(false);
    runFor();
    const element = document.createElement('div');
    const empty = document.createElement('div');

    expect(leaveElement(element, 'fade-out', motion(false))).toBeUndefined();
    expect(element.hasAttribute('inert')).toBe(true);
    expect(leaveElement(empty, '', motion(false))).toBeUndefined();
    expect(empty.hasAttribute('inert')).toBe(true);
  });

  it('settles once the promise of the function settles, at once when it returns none', async () => {
    reduceMotion(false);
    let finish!: (value: string) => void;
    const animation = vi.fn((_element: HTMLElement) => new Promise<string>(resolve => finish = resolve));
    const element = document.createElement('div');
    const settled = vi.fn();

    leaveElement(element, animation, motion(false))!.then(settled);
    expect(animation).toHaveBeenCalledExactlyOnceWith(element);
    finish('done');
    await flush();

    expect(settled).toHaveBeenCalledExactlyOnceWith(undefined);
    expect(leaveElement(element, vi.fn<() => void>(), motion(false))).toBeUndefined();
  });

  it('settles at once, inert, with the motion reduced, unless told to ignore it', () => {
    reduceMotion(true);
    runFor('0.3s', 'transition');
    const reduced = document.createElement('div');
    const ignored = document.createElement('div');

    expect(leaveElement(reduced, 'fade-out', motion(false))).toBeUndefined();
    expect(reduced.hasAttribute('inert')).toBe(true);
    expect(reduced.className).toBe('');
    expect(leaveElement(ignored, 'fade-out', motion(true))).toBeInstanceOf(Promise);
  });
});
