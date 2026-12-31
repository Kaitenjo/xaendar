// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

/**
 * The function each element registered with `onLeave`, which the runtime calls when it is about to remove it.
 */
const handlers = new Map<Element, (element: Element) => Promise<void> | void>();

vi.mock('@xaendar/core', async importOriginal => Object.assign({}, await importOriginal<object>(), {
  onLeave: (element: Element, handler: (element: Element) => Promise<void> | void) => handlers.set(element, handler)
}));

vi.mock('../../utils/element-animation/element-animation.utils', () => ({
  enterElement: vi.fn(),
  leaveElement: vi.fn(() => Promise.resolve())
}));

// The namespace keeps the type of the symbol, which destructuring widens
const core = await import('@xaendar/core');
const { _resolveDirective, _setInput, CustomDirective } = core;
const { enterElement, leaveElement } = await import('../../utils/element-animation/element-animation.utils');
const { RowMotion } = await import('../../models/row-motion/row-motion.model');
const { AnimationDirective } = await import('./animation.directive');

/**
 * Creates the directive applied to a new element, with the inputs given, as a template binds them.
 */
function apply(inputs: Record<string, unknown>): { directive: InstanceType<typeof AnimationDirective>, element: HTMLElement } {
  const element = document.createElement('li');
  const directive = new AnimationDirective();
  directive[core._SET_DIRECTIVE_ELEMENT] = element;
  for (const name in inputs) {
    setInput(directive, name, inputs[name]);
  }

  return { directive, element };
}

/**
 * Sets an input of the directive, as a template binding a literal does.
 */
function setInput(directive: InstanceType<typeof AnimationDirective>, name: string, value: unknown): void {
  _setInput(undefined as never, directive, { name, value } as never);
}

afterEach(() => {
  handlers.clear();
  vi.clearAllMocks();
});

describe('AnimationDirective', () => {
  it('is the custom directive of the selector animation', () => {
    expect(_resolveDirective({ selector: 'animation' }, CustomDirective, undefined)).toBe(AnimationDirective);
  });

  it('creates no signal for the inputs the template leaves out', () => {
    const { directive, element } = apply({ enter: 'fade-in' });
    const created = vi.spyOn(Signal, 'State');

    directive.onInit();
    directive.afterRender();
    directive.onDestroy();

    expect(enterElement).toHaveBeenCalledExactlyOnceWith(element, 'fade-in', directive);
    expect(created).not.toHaveBeenCalled();
    created.mockRestore();
  });

  it('starts the entry of the element with the animation of enter as it starts', () => {
    const slideIn = vi.fn();
    const { directive, element } = apply({ enter: 'fade-in' });
    const other = apply({ enter: slideIn, ignoreReducedMotion: true });

    directive.onInit();
    other.directive.onInit();

    expect(vi.mocked(enterElement).mock.calls).toEqual([[element, 'fade-in', directive], [other.element, slideIn, other.directive]]);
    expect(directive.ignoreReducedMotion()).toBe(false);
    expect(other.directive.ignoreReducedMotion()).toBe(true);
  });

  it('registers the exit of the element, reading the animation of leave when the element leaves', async () => {
    const { directive, element } = apply({ leave: 'fade-out' });
    directive.onInit();
    setInput(directive, 'leave', 'slide-out');
    setInput(directive, 'ignoreReducedMotion', true);

    const leaving = handlers.get(element)!(element);

    expect(leaving).toBeInstanceOf(Promise);
    expect(leaveElement).toHaveBeenCalledExactlyOnceWith(element, 'slide-out', directive);
    expect(directive.ignoreReducedMotion()).toBe(true);
    await leaving;
  });

  it('has the row that moves give up the classes of its move before it leaves', () => {
    const { directive, element } = apply({ leave: 'fade-out', move: 'slide' });
    document.createElement('ul').append(element);
    const release = vi.spyOn(RowMotion.prototype, 'release');
    directive.onInit();
    directive.afterRender();

    void handlers.get(element)!(element);

    expect(release).toHaveBeenCalledExactlyOnceWith(element);
    expect(release).toHaveBeenCalledBefore(vi.mocked(leaveElement));
    directive.onDestroy();
  });

  it('registers no exit without an animation of leave as it starts', () => {
    const { directive, element } = apply({ enter: 'fade-in' });

    directive.onInit();

    expect(handlers.has(element)).toBe(false);
    expect(enterElement).toHaveBeenCalledExactlyOnceWith(element, 'fade-in', directive);
  });

  it('follows the element among the rows beside it from when it is rendered until it is removed, only with a move', () => {
    const list = document.createElement('ul');
    const { directive, element } = apply({ move: 'slide' });
    const other = apply({ enter: 'fade-in' });
    list.append(element, other.element);

    other.directive.afterRender();
    expect(core._rowsObserver(list)).toBeUndefined();
    directive.afterRender();
    expect(core._rowsObserver(list)).toBeInstanceOf(RowMotion);

    other.directive.onDestroy();
    directive.onDestroy();
    expect(core._rowsObserver(list)).toBeUndefined();
  });
});
