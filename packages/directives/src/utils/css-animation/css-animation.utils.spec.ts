// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { enterClass, playClass, prefersReducedMotion, readAnimationTimes } from './css-animation.utils';

/**
 * Makes the computed style of every element hold the given animation and transition properties.
 */
function styleWith(properties: Partial<Record<'animationName' | 'animationDuration' | 'animationDelay' | 'animationIterationCount' | 'transitionProperty' | 'transitionDuration' | 'transitionDelay', string>>): void {
  vi.spyOn(window, 'getComputedStyle').mockReturnValue(properties as CSSStyleDeclaration);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('prefersReducedMotion', () => {
  it('reads the media query of the reduced motion, false where there is no matchMedia', () => {
    const matchMedia = vi.fn((query: string) => ({ matches: query === '(prefers-reduced-motion: reduce)' }));
    vi.stubGlobal('matchMedia', matchMedia);
    expect(prefersReducedMotion()).toBe(true);

    vi.stubGlobal('matchMedia', undefined);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('asks the list once, following its setting, and again to another matchMedia', () => {
    const list = { matches: true };
    const matchMedia = vi.fn(() => list);
    vi.stubGlobal('matchMedia', matchMedia);
    expect(prefersReducedMotion()).toBe(true);
    list.matches = false;
    expect(prefersReducedMotion()).toBe(false);
    expect(matchMedia).toHaveBeenCalledExactlyOnceWith('(prefers-reduced-motion: reduce)');

    const other = vi.fn(() => ({ matches: true }));
    vi.stubGlobal('matchMedia', other);
    expect(prefersReducedMotion()).toBe(true);
    expect(other).toHaveBeenCalledOnce();
  });
});

describe('readAnimationTimes', () => {
  it('reads the longest run and the last end of the animations and the transitions, the shorter lists repeated', () => {
    styleWith({
      animationName: 'a, b',
      animationDuration: '0.2s, 100ms',
      animationDelay: '50ms',
      animationIterationCount: '2, infinite',
      transitionDuration: '0.3s, 0s',
      transitionDelay: '0s, 1s'
    });

    expect(readAnimationTimes(document.createElement('div'))).toEqual({ duration: 400, end: 450, names: new Set(['a', 'b', 'all']) });
  });

  it('counts the animations and the transitions by their names, every other list repeated as CSS does', () => {
    styleWith({ animationName: 'a, b', animationDuration: '1s', animationDelay: '0s, 2s' });
    expect(readAnimationTimes(document.createElement('div'))).toEqual({ duration: 1000, end: 3000, names: new Set(['a', 'b']) });

    styleWith({ transitionProperty: 'opacity, transform', transitionDuration: '1s', transitionDelay: '0s, 2s' });
    expect(readAnimationTimes(document.createElement('div'))).toEqual({ duration: 1000, end: 3000, names: new Set(['opacity', 'transform']) });

    styleWith({ animationName: 'a', animationDuration: '1s', transitionProperty: 'opacity', transitionDuration: '0s, 1s' });
    expect(readAnimationTimes(document.createElement('div'))).toEqual({ duration: 1000, end: 1000, names: new Set(['a']) });

    styleWith({ transitionProperty: 'none', transitionDuration: '1s' });
    expect(readAnimationTimes(document.createElement('div'))).toEqual({ duration: 0, end: 0, names: new Set() });
  });

  it('passes over the animations without name, the empty lists and the times that are not times', () => {
    styleWith({ animationName: 'none', animationDuration: '1s', transitionDuration: 'auto', transitionDelay: '' });
    expect(readAnimationTimes(document.createElement('div'))).toEqual({ duration: 0, end: 0, names: new Set() });

    styleWith({ animationDuration: '1s' });
    expect(readAnimationTimes(document.createElement('div'))).toEqual({ duration: 0, end: 0, names: new Set() });

    styleWith({ animationName: 'a', animationDuration: '', animationIterationCount: '1', transitionDuration: '0.1s', transitionDelay: 'auto' });
    expect(readAnimationTimes(document.createElement('div'))).toEqual({ duration: 100, end: 100, names: new Set(['all']) });
  });

  it('reads the animations and the transitions the browser runs, where it makes them animations, instead of the declared ones', () => {
    vi.stubGlobal('CSSTransition', class { });
    const style = vi.spyOn(window, 'getComputedStyle');
    const element = document.createElement('div');
    const timing = (activeDuration: number, duration: number, delay: number, localTime: number | null) => ({ effect: { getComputedTiming: () => ({ activeDuration, duration, delay, localTime }) } });
    element.getAnimations = () => [
      { animationName: 'fadeOut', ...timing(1000, 1000, -600, null) },
      { transitionProperty: 'opacity', ...timing(2000, 2000, 0, 500) },
      { animationName: 'spin', ...timing(Infinity, 300, 0, 0) },
      { animationName: 'done', ...timing(500, 500, 0, 500) },
      { transitionProperty: 'width', ...timing(0, 0, 100, 0) },
      { ...timing(5000, 5000, 0, 0) }
    ] as unknown as Animation[];

    expect(readAnimationTimes(element)).toEqual({ duration: 2000, end: 1500, names: new Set(['fadeOut', 'opacity', 'spin']) });
    element.getAnimations = () => [];
    expect(readAnimationTimes(element)).toEqual({ duration: 0, end: 0, names: new Set() });
    expect(style).not.toHaveBeenCalled();
  });

  it('ends an animation started into its run by a negative delay sooner, and counts none started past its end', () => {
    styleWith({ animationName: 'fadeOut', animationDuration: '1s', animationDelay: '-0.6s' });
    expect(readAnimationTimes(document.createElement('div'))).toEqual({ duration: 1000, end: 400, names: new Set(['fadeOut']) });

    styleWith({ animationName: 'a, b', animationDuration: '1s, 300ms', animationDelay: '-1s, -100ms', transitionDuration: '0.1s', transitionDelay: '-200ms' });
    expect(readAnimationTimes(document.createElement('div'))).toEqual({ duration: 300, end: 200, names: new Set(['b']) });
  });
});

describe('playClass', () => {
  it('applies the class and settles nothing when the element runs no animation', () => {
    styleWith({ transitionDuration: '0s' });
    const element = document.createElement('div');

    expect(playClass(element, 'fade')).toBeUndefined();
    expect(element.classList.contains('fade')).toBe(true);
  });

  it('applies the class and settles once the animation it runs on the element ends', async () => {
    vi.useFakeTimers();
    styleWith({ animationName: 'fade', animationDuration: '0.2s', animationIterationCount: '1' });
    const element = document.createElement('div');
    const settled = vi.fn();

    playClass(element, 'fade')!.then(settled);
    await Promise.resolve();
    expect(settled).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    const event = new Event('animationend');
    Object.defineProperty(event, 'elapsedTime', { value: 0.2 });
    element.dispatchEvent(event);
    await Promise.resolve();

    expect(settled).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });

  it('reads together, in the next microtask, the elements leaving after the first sixteen, settling at once the ones running none', async () => {
    const style = vi.spyOn(window, 'getComputedStyle')
      .mockImplementation(element => (element.id === 'animated' ? { animationName: 'fade', animationDuration: '0.2s' } : {}) as CSSStyleDeclaration);
    for (let i = 0; i < 16; i++) {
      expect(playClass(document.createElement('div'), 'fade')).toBeUndefined();
    }

    const plain = document.createElement('div');
    const animated = Object.assign(document.createElement('div'), { id: 'animated' });
    const [plainLeft, animatedLeft] = [vi.fn(), vi.fn()];
    playClass(plain, 'fade')!.then(plainLeft);
    playClass(animated, 'fade')!.then(animatedLeft);
    expect(plain.className).toBe('fade');
    expect(style).toHaveBeenCalledTimes(16);

    await new Promise(resolve => setTimeout(resolve));
    expect(style).toHaveBeenCalledTimes(18);
    expect(plainLeft).toHaveBeenCalledOnce();
    expect(animatedLeft).not.toHaveBeenCalled();

    animated.dispatchEvent(cancelOf('fade'));
    await Promise.resolve();
    expect(animatedLeft).toHaveBeenCalledOnce();
  });

  it('asks each root once for the animations of the elements read together, but the ones of their pseudo-elements', async () => {
    vi.stubGlobal('CSSTransition', class { });
    const own = vi.fn(() => new Array<Animation>());
    const create = () => Object.assign(document.createElement('div'), { getAnimations: own });
    const root = document.createElement('div').attachShadow({ mode: 'open' });
    const [twice, pseudo, still, detached] = [create(), create(), create(), create()];
    root.append(twice, pseudo, still);
    const fragment = document.createDocumentFragment();
    fragment.append(detached);
    const run = (target: Element | null, transitionProperty: string, pseudoElement: string | null = null) =>
      ({ transitionProperty, effect: { target, pseudoElement, getComputedTiming: () => ({ activeDuration: 200, duration: 200, delay: 0, localTime: 0 }) } });
    const getAnimations = vi.fn(() => [run(twice, 'opacity'), run(twice, 'translate'), run(pseudo, 'opacity', '::before'), run(null, 'opacity')]);
    Object.assign(root, { getAnimations });
    for (let i = 0; i < 16; i++) {
      playClass(create(), 'fade');
    }

    const left = new Array<string>();
    playClass(twice, 'fade')!.then(() => left.push('twice'));
    playClass(pseudo, 'fade')!.then(() => left.push('pseudo'));
    playClass(still, 'fade')!.then(() => left.push('still'));
    playClass(detached, 'fade')!.then(() => left.push('detached'));
    await new Promise(resolve => setTimeout(resolve));

    expect(getAnimations).toHaveBeenCalledOnce();
    expect(own).toHaveBeenCalledTimes(16);
    expect(left).toEqual(['pseudo', 'still', 'detached']);

    twice.dispatchEvent(Object.assign(new Event('transitioncancel'), { propertyName: 'translate' }));
    await Promise.resolve();
    expect(left).toEqual(['pseudo', 'still', 'detached', 'twice']);
  });
});

/**
 * Creates the event of an animation cancelled.
 */
function cancelOf(animationName: string): Event {
  return Object.assign(new Event('animationcancel'), { animationName });
}

describe('enterClass', () => {
  /**
   * Creates elements whose computed style, read through a spy recording the reads, holds an animation for the ones
   * whose id starts with `animated`.
   */
  function create(...ids: string[]): { elements: HTMLElement[], calls: string[] } {
    const calls = new Array<string>();
    vi.spyOn(window, 'getComputedStyle').mockImplementation(element => {
      calls.push(`read ${element.id}`);
      return (element.id.startsWith('animated') ? { animationName: 'run', animationDuration: '0.2s' } : {}) as CSSStyleDeclaration;
    });
    const elements = ids.map(id => {
      const element = document.createElement('div');
      element.id = id;
      const remove = element.classList.remove.bind(element.classList);
      vi.spyOn(element.classList, 'remove').mockImplementation((...tokens: string[]) => {
        calls.push(`remove ${id}`);
        remove(...tokens);
      });
      return element;
    });

    return { elements, calls };
  }

  it('removes at once the class of an element running no animation, and at the end of its animation the one of an element running one', async () => {
    const { elements: [plain, animated], calls } = create('plain', 'animated');

    enterClass(plain, 'in');
    enterClass(animated, 'in');
    expect(calls).toEqual(['read plain', 'remove plain', 'read animated']);
    expect(plain.className).toBe('');
    expect(animated.className).toBe('in');

    animated.dispatchEvent(cancelOf('run'));
    expect(animated.className).toBe('');
    await Promise.resolve();
  });

  it('reads together, in the next microtask, the elements entering after the first sixteen, every style before any class is removed', async () => {
    const first = Array.from({ length: 16 }, (_, index) => `first-${index}`);
    const { elements, calls } = create(...first, 'late-0', 'animated-late', 'late-1');

    for (let i = 0; i < elements.length; i++) {
      enterClass(elements[i], 'in');
    }

    expect(elements.slice(0, 16).map(element => element.className)).toEqual(first.map(() => ''));
    expect(elements.slice(16).map(element => element.className)).toEqual(['in', 'in', 'in']);
    expect(calls).toHaveLength(32);

    await Promise.resolve();
    expect(calls.slice(32)).toEqual(['read late-0', 'read animated-late', 'read late-1', 'remove late-0', 'remove late-1']);
    expect(elements[17].className).toBe('in');

    elements[17].dispatchEvent(cancelOf('run'));
    expect(elements[17].className).toBe('');
  });

  it('reads at once again the elements entering once the microtask has run', async () => {
    const ids = Array.from({ length: 17 }, (_, index) => `first-${index}`);
    const { elements, calls } = create(...ids, 'next');
    for (let i = 0; i < 17; i++) {
      enterClass(elements[i], 'in');
    }

    expect(elements[16].className).toBe('in');
    await Promise.resolve();
    expect(elements[16].className).toBe('');
    calls.length = 0;

    enterClass(elements[17], 'in');
    expect(calls).toEqual(['read next', 'remove next']);
    await Promise.resolve();
  });
});
