// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnimationEnd, END_MARGIN } from './animation-end.model';

/**
 * Dispatches on a target an event of the end of an animation or a transition, which bubbles, as the browsers do.
 */
function dispatch(target: Element, type: string, elapsedTime = 0, name = 'fade'): void {
  const event = new Event(type, { bubbles: true });
  Object.defineProperty(event, 'elapsedTime', { value: elapsedTime });
  Object.defineProperty(event, type.startsWith('animation') ? 'animationName' : 'propertyName', { value: name });
  target.dispatchEvent(event);
}

/**
 * Gives the times of animations ending at the time given, named as given.
 */
const times = (end: number, ...names: string[]) => ({ duration: end, end, names: new Set(names.length ? names : ['fade']), animates: true });

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('AnimationEnd', () => {
  it('settles at the end of the last animation of the element itself, then stops listening', () => {
    const element = document.createElement('div');
    const child = element.appendChild(document.createElement('span'));
    const resolve = vi.fn();
    new AnimationEnd(element, times(300), resolve);

    vi.advanceTimersByTime(300);
    dispatch(child, 'animationend', 0.3);
    expect(resolve).not.toHaveBeenCalled();

    dispatch(element, 'animationend', 0.3);
    dispatch(element, 'transitionend', 0.3);
    expect(resolve).toHaveBeenCalledOnce();
  });

  it('waits past the end of an animation ending before the last one, as one starting later after a delay', () => {
    const element = document.createElement('div');
    const resolve = vi.fn();
    // fade-out 200ms, then collapse 200ms once it ended
    new AnimationEnd(element, times(400), resolve);

    vi.advanceTimersByTime(200);
    dispatch(element, 'animationend', 0.2);
    expect(resolve).not.toHaveBeenCalled();

    vi.advanceTimersByTime(200);
    dispatch(element, 'animationend', 0.2);
    expect(resolve).toHaveBeenCalledOnce();
  });

  it('settles when an animation or a transition of the element is cancelled', () => {
    const element = document.createElement('div');
    const animation = vi.fn();
    const transition = vi.fn();
    new AnimationEnd(element, times(300), animation);
    dispatch(element, 'animationcancel');
    new AnimationEnd(element, times(300), transition);
    dispatch(element, 'transitioncancel');

    expect(animation).toHaveBeenCalledOnce();
    expect(transition).toHaveBeenCalledOnce();
  });

  it('settles at the cancel of an animation or a transition it waits for only, not of another one', () => {
    const element = document.createElement('div');
    const animation = vi.fn();
    const transition = vi.fn();
    const all = vi.fn();
    new AnimationEnd(element, times(300, 'leave', 'opacity'), animation);
    new AnimationEnd(element, times(300, 'leave', 'opacity'), transition);
    new AnimationEnd(element, times(300, 'all'), all);

    dispatch(element, 'animationcancel', 0, 'enter');
    dispatch(element, 'transitioncancel', 0, 'transform');
    expect(animation).not.toHaveBeenCalled();
    expect(transition).not.toHaveBeenCalled();
    expect(all).toHaveBeenCalledOnce();

    dispatch(element, 'animationcancel', 0, 'leave');
    expect(animation).toHaveBeenCalledOnce();
    expect(transition).toHaveBeenCalledOnce();
  });

  it('waits on at the cancel of an animation or a transition one of the same name it waits for replaced, until that one is cancelled', () => {
    const element = document.createElement('div');
    const resolve = vi.fn();
    const animations = [{ playState: 'running' }, { playState: 'running' }];
    new AnimationEnd(element, { ...times(300, 'fade', 'opacity'), animations: animations as Animation[] }, resolve);

    dispatch(element, 'transitioncancel', 0, 'opacity');
    dispatch(element, 'animationcancel', 0, 'fade');
    expect(resolve).not.toHaveBeenCalled();

    animations[1].playState = 'idle';
    dispatch(element, 'transitioncancel', 0, 'opacity');
    expect(resolve).toHaveBeenCalledOnce();
  });

  it('settles once the time of the animations has passed with the margin, without their events', () => {
    const element = document.createElement('div');
    const resolve = vi.fn();
    new AnimationEnd(element, times(500), resolve);

    vi.advanceTimersByTime(500 + END_MARGIN - 1);
    expect(resolve).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(resolve).toHaveBeenCalledOnce();
    dispatch(element, 'animationend', 0.2);
    expect(resolve).toHaveBeenCalledOnce();
  });
});
