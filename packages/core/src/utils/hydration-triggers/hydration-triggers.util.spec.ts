// @vitest-environment happy-dom
import { KEY_MODIFIERS } from '@xaendar/internals';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { _EVENT_CONTRACT_KEY, _REPLAYED_KEY, _STREAM_EVENT, WAITS_FOR_HYDRATION } from '../../costants';
import { ArmedTriggers } from '../../models/armed-triggers/armed-triggers';
import type { _Context } from '../../types/context.type';
import { _scope, EMPTY_LAYOUT } from '../context/context.util';
import { _isKey } from '../key-event/key-event.util';
import { reportError } from '../report-error/report-error.util';
import { _enableHydrateTriggers, armTriggers, cancelElementHydration, deferElementHydration, isInteraction, keepInert, recordEvents, replayContractEvents, replayElementEvents, replayEvents, toIdle, waitedForTrigger, watchedTriggers, whenUsed } from './hydration-triggers.util';

vi.mock('../report-error/report-error.util', () => ({ reportError: vi.fn() }));

/**
 * The IntersectionObserver standing for the one of the browser: `intersect` calls its callback with the elements whose
 * intersection changed.
 */
class FakeIntersectionObserver {
  public static created = new Array<FakeIntersectionObserver>();
  public readonly observed = new Array<Element>();
  public disconnected = false;

  constructor(private readonly _callback: IntersectionObserverCallback, public readonly options?: IntersectionObserverInit) {
    FakeIntersectionObserver.created.push(this);
  }

  public static get last(): FakeIntersectionObserver {
    return FakeIntersectionObserver.created[FakeIntersectionObserver.created.length - 1];
  }

  public observe(element: Element): void {
    this.observed.push(element);
  }

  public unobserve(element: Element): void {
    this.observed.splice(this.observed.indexOf(element), 1);
  }

  public disconnect(): void {
    this.disconnected = true;
  }

  public intersect(...entries: Array<[target: Element, isIntersecting: boolean]>): void {
    this._callback(entries.map(([target, isIntersecting]) => ({ target, isIntersecting })) as IntersectionObserverEntry[], this as unknown as IntersectionObserver);
  }
}

/**
 * The lists each test arms, disarmed once it is done, so that the next one starts with no list waiting.
 */
const armedLists = new Array<ArmedTriggers<string>>();

/**
 * Arms some triggers, whose function receives `'block'`.
 */
function arm(triggers: Parameters<typeof armTriggers>[0], elements: readonly Element[], fire: (argument: string) => void = vi.fn(), context?: _Context): ArmedTriggers<string> {
  const armed = armTriggers<string>(triggers, elements, fire, 'block', context);
  armedLists.push(armed);
  return armed;
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeIntersectionObserver.created = [];
  vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
});

afterEach(() => {
  for (let i = 0; i < armedLists.length; i++) {
    armedLists[i].disarm();
  }

  armedLists.length = 0;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

/**
 * Waits for the events to be replayed, each in a microtask of its own.
 *
 * @returns A promise fulfilled once they are.
 */
async function replays(): Promise<void> {
  for (let i = 0; i < 20; i++) {
    await Promise.resolve();
  }
}

// The components of this spec are not compiled by the plugin, which installs what waits for their trigger
_enableHydrateTriggers();

describe('armTriggers', () => {
  it('fires load once the code running now is done, once, with its argument', () => {
    const fire = vi.fn();

    arm(['load'], [], fire);
    expect(fire).not.toHaveBeenCalled();
    vi.runAllTimers();

    expect(fire).toHaveBeenCalledExactlyOnceWith('block');
  });

  it('fires the lists waiting for the browser to be idle with a single callback, in order, while it stays idle', () => {
    const idle = vi.fn((_callback: IdleRequestCallback) => idle.mock.calls.length);
    vi.stubGlobal('requestIdleCallback', idle);
    vi.stubGlobal('cancelIdleCallback', vi.fn());
    const order = new Array<string>();
    let remaining = 1;
    const deadline = { timeRemaining: () => remaining } as IdleDeadline;

    arm(['idle'], [], () => order.push('first'));
    arm(['idle'], [], () => {
      order.push('second');
      remaining = 0;
    });
    arm(['idle'], [], () => order.push('third'));
    expect(idle).toHaveBeenCalledOnce();

    idle.mock.calls[0][0](deadline);
    expect(order).toEqual(['first', 'second']);
    expect(idle).toHaveBeenCalledTimes(2);

    remaining = 1;
    idle.mock.calls[1][0](deadline);
    expect(order).toEqual(['first', 'second', 'third']);
    expect(idle).toHaveBeenCalledTimes(2);
  });

  it('no longer waits for the browser to be idle once disarmed, canceling the callback with the last list', () => {
    const idle = vi.fn((_callback: IdleRequestCallback) => 7);
    const cancel = vi.fn();
    vi.stubGlobal('requestIdleCallback', idle);
    vi.stubGlobal('cancelIdleCallback', cancel);
    const fire = vi.fn();

    const first = arm(['idle'], [], fire);
    const second = arm(['idle'], [], fire);
    first.disarm();
    expect(cancel).not.toHaveBeenCalled();
    second.disarm();
    expect(cancel).toHaveBeenCalledExactlyOnceWith(7);

    idle.mock.calls[0][0]({ timeRemaining: () => 1 } as IdleDeadline);
    expect(fire).not.toHaveBeenCalled();

    arm(['idle'], [], fire);
    expect(idle).toHaveBeenCalledTimes(2);
  });

  it('leaves the other lists waiting for the browser to be idle when one throws', () => {
    const idle = vi.fn((_callback: IdleRequestCallback) => 7);
    vi.stubGlobal('requestIdleCallback', idle);
    vi.stubGlobal('cancelIdleCallback', vi.fn());
    const fire = vi.fn();
    arm(['idle'], [], () => {
      throw new Error('fire');
    });
    arm(['idle'], [], fire);

    expect(() => idle.mock.calls[0][0]({ timeRemaining: () => 1 } as IdleDeadline)).toThrow('fire');
    expect(idle).toHaveBeenCalledTimes(2);

    idle.mock.calls[1][0]({ timeRemaining: () => 1 } as IdleDeadline);
    expect(fire).toHaveBeenCalledOnce();
  });

  it('fires idle once the code running now is done where requestIdleCallback is missing', () => {
    vi.stubGlobal('requestIdleCallback', undefined);
    const fire = vi.fn();

    arm(['idle'], [], fire);
    vi.runAllTimers();

    expect(fire).toHaveBeenCalledOnce();
  });

  it('fires idle at the latest once the time it declares has passed, and no later once the browser was idle', () => {
    const idle = vi.fn((_callback: IdleRequestCallback) => 7);
    vi.stubGlobal('requestIdleCallback', idle);
    vi.stubGlobal('cancelIdleCallback', vi.fn());
    const late = vi.fn();
    const early = vi.fn();

    arm([{ kind: 'idle', timeout: 500 }], [], late);
    vi.advanceTimersByTime(499);
    expect(late).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(late).toHaveBeenCalledOnce();

    arm([{ kind: 'idle', timeout: 500 }], [], early);
    idle.mock.calls[1][0]({ timeRemaining: () => 1 } as IdleDeadline);
    vi.runAllTimers();
    expect(early).toHaveBeenCalledOnce();
  });

  it('fires timer once its time has passed', () => {
    const fire = vi.fn();

    arm([{ kind: 'timer', delay: 500 }], [], fire);
    vi.advanceTimersByTime(499);
    expect(fire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fire).toHaveBeenCalledOnce();

    arm([{ kind: 'timer', delay: 500 }], [], fire).disarm();
    vi.runAllTimers();
    expect(fire).toHaveBeenCalledOnce();
  });

  it('fires hover when the pointer moves over one of the elements or the focus enters it, before the listeners inside it', () => {
    const element = document.body.appendChild(document.createElement('div'));
    const button = element.appendChild(document.createElement('button'));
    const order = new Array<string>();
    button.addEventListener('mouseover', () => order.push('handler'));
    const fire = vi.fn(() => order.push('fire'));

    arm(['hover'], [element], fire);
    button.dispatchEvent(new Event('mouseover', { bubbles: true }));
    expect(order).toEqual(['fire', 'handler']);

    arm(['hover'], [element], fire);
    button.dispatchEvent(new Event('focusin', { bubbles: true }));
    button.dispatchEvent(new Event('focusin', { bubbles: true }));
    expect(fire).toHaveBeenCalledTimes(2);
  });

  it('watches the element a trigger names in place of the elements, with the options of the observer of visible', () => {
    const elements = [document.createElement('p')];
    const named = document.body.appendChild(document.createElement('button'));
    const fire = vi.fn();

    arm([{ kind: 'visible', target: () => named, options: { rootMargin: '10px' } }], elements, fire);
    expect(FakeIntersectionObserver.last.observed).toEqual([named]);
    expect(FakeIntersectionObserver.last.options).toEqual({ rootMargin: '10px' });

    arm([{ kind: 'visible', options: { threshold: 1 } }], elements, fire);
    expect(FakeIntersectionObserver.last.observed).toEqual(elements);
    expect(FakeIntersectionObserver.last.options).toEqual({ threshold: 1 });

    arm([{ kind: 'interaction', target: () => named }], elements, fire);
    elements[0].click();
    expect(fire).not.toHaveBeenCalled();
    named.click();
    expect(fire).toHaveBeenCalledOnce();
  });

  it('reads the element a trigger names and the options of visible with the component and the context of the block, once armed', () => {
    const named = document.body.appendChild(document.createElement('button'));
    const component = { named, margin: '20px' };
    const context = _scope(null, EMPTY_LAYOUT, undefined, component);
    const target = vi.fn(function (this: typeof component, _context: _Context) {
      return this.named;
    });
    const options = vi.fn(function (this: typeof component, _context: _Context) {
      return { rootMargin: this.margin };
    });

    arm([{ kind: 'visible', target, options }], [], vi.fn(), context);

    expect(FakeIntersectionObserver.last.observed).toEqual([named]);
    expect(FakeIntersectionObserver.last.options).toEqual({ rootMargin: '20px' });
    expect(target.mock.contexts[0]).toBe(component);
    expect(target.mock.calls[0][0]).toBe(context);
    expect(options.mock.contexts[0]).toBe(component);
    expect(options.mock.calls[0][0]).toBe(context);
  });

  it('observes with the options of visible given as an object, with the context of the block', () => {
    const elements = [document.createElement('p')];

    arm([{ kind: 'visible', options: { threshold: 0.5 } }], elements, vi.fn(), { component: {} } as unknown as _Context);

    expect(FakeIntersectionObserver.last.observed).toEqual(elements);
    expect(FakeIntersectionObserver.last.options).toEqual({ threshold: 0.5 });
  });

  it('fires visible when one of the elements enters the viewport, then stops observing them', () => {
    const elements = [document.createElement('p'), document.createElement('b')];
    const other = document.createElement('i');
    const fire = vi.fn();
    const otherFire = vi.fn();

    arm(['visible'], elements, fire);
    arm(['visible'], [other], otherFire);
    const observer = FakeIntersectionObserver.last;
    expect(FakeIntersectionObserver.created).toHaveLength(1);
    expect(observer.observed).toEqual([elements[0], elements[1], other]);

    observer.intersect([elements[0], false], [elements[1], false]);
    expect(fire).not.toHaveBeenCalled();
    observer.intersect([elements[0], false], [elements[1], true]);
    expect(fire).toHaveBeenCalledOnce();
    expect(otherFire).not.toHaveBeenCalled();
    expect(observer.observed).toEqual([other]);
    expect(observer.disconnected).toBe(false);
  });

  it('observes in place of an element generating no box the elements rendered in its place, its shadow root\'s, a slot\'s and its children', () => {
    const before = document.body.appendChild(document.createElement('p'));
    const host = document.body.appendChild(document.createElement('x-a'));
    const light = host.appendChild(document.createElement('span'));
    const root = host.attachShadow({ mode: 'open' });
    const header = root.appendChild(document.createElement('header'));
    const wrapper = root.appendChild(document.createElement('div'));
    const nested = wrapper.appendChild(document.createElement('em'));
    wrapper.appendChild(document.createElement('slot'));
    const empty = document.body.appendChild(document.createElement('section'));
    const boxless = new Set<Element>([host, wrapper, wrapper.lastElementChild!, empty]);
    const computed = window.getComputedStyle;
    vi.spyOn(window, 'getComputedStyle').mockImplementation(element => boxless.has(element) ? { display: 'contents' } as CSSStyleDeclaration : computed(element));
    const fire = vi.fn();

    arm(['visible'], [before, host, empty], fire);
    arm(['visible'], [empty], vi.fn());
    const observer = FakeIntersectionObserver.last;
    expect(observer.observed).toEqual([before, header, nested, light, empty]);

    observer.intersect([light, true]);
    expect(fire).toHaveBeenCalledOnce();
    vi.mocked(window.getComputedStyle).mockRestore();
  });

  it('observes the children of a form generating no box, whatever its fields named like the members leading to them, which the browser gives in place of those', () => {
    const form = document.body.appendChild(document.createElement('form'));
    const field = form.appendChild(document.createElement('input'));
    // happy-dom keeps the members of the form
    for (const name of ['children', 'firstElementChild', 'nextElementSibling', 'shadowRoot']) {
      Object.defineProperty(form, name, { configurable: true, value: document.createElement('input') });
    }
    form.style.display = 'contents';

    arm(['visible'], [form], vi.fn());
    expect(FakeIntersectionObserver.last.observed).toEqual([field]);
  });

  it('shares an observer among the triggers observing with the same options object, dropped once it watches nothing', () => {
    const options = { rootMargin: '10px' };
    const [first, second, third] = [document.createElement('p'), document.createElement('b'), document.createElement('i')];

    const armedFirst = arm([{ kind: 'visible', options }], [first]);
    const armedSecond = arm([{ kind: 'visible', options }], [second]);
    arm([{ kind: 'visible', options: { rootMargin: '10px' } }], [third]);
    expect(FakeIntersectionObserver.created).toHaveLength(2);
    const shared = FakeIntersectionObserver.created[0];
    expect(shared.observed).toEqual([first, second]);

    armedFirst.disarm();
    expect(shared.disconnected).toBe(false);
    armedSecond.disarm();
    expect(shared.disconnected).toBe(true);

    arm([{ kind: 'visible', options }], [first]);
    expect(FakeIntersectionObserver.created).toHaveLength(3);
  });

  it('drops the observer of the triggers declaring no options once it watches nothing, creating another for the next one', () => {
    const element = document.createElement('p');
    const fire = vi.fn();

    const armed = arm(['visible'], [element], fire);
    const observer = FakeIntersectionObserver.last;
    armed.disarm();
    expect(observer.disconnected).toBe(true);

    observer.intersect([element, true]);
    expect(fire).not.toHaveBeenCalled();

    arm(['visible'], [element], fire);
    expect(FakeIntersectionObserver.created).toHaveLength(2);
  });

  it('fires every list watching an element, observed again for each one so that the browser tells it of the element', () => {
    const element = document.createElement('p');
    const fires = [vi.fn(), vi.fn(), vi.fn(), vi.fn()];
    const armed = fires.map(fire => arm(['visible'], [element], fire));
    const observer = FakeIntersectionObserver.last;
    expect(observer.observed).toEqual([element]);

    armed[1].disarm();
    armed[3].disarm();
    armed[3] = arm(['visible'], [element], fires[3]);
    armed[0].disarm();
    observer.intersect([element, true]);

    expect(fires.map(fire => fire.mock.calls.length)).toEqual([0, 0, 1, 1]);
    expect(observer.disconnected).toBe(true);
  });

  it('fires the other lists the browser tells of at once when one throws, reporting the error', () => {
    const elements = [document.createElement('p'), document.createElement('b'), document.createElement('i')];
    const error = new Error('hydration failed');
    const fires = [vi.fn(() => {
      throw error;
    }), vi.fn(), vi.fn()];
    arm(['visible'], [elements[0]], fires[0]);
    arm(['visible'], [elements[1]], fires[1]);
    // Two lists on the same element: the second fires although the first throws
    arm(['visible'], [elements[1]], fires[2]);
    vi.mocked(reportError).mockClear();

    FakeIntersectionObserver.last.intersect([elements[0], true], [elements[1], true]);

    expect(fires.map(fire => fire.mock.calls.length)).toEqual([1, 1, 1]);
    expect(reportError).toHaveBeenCalledExactlyOnceWith(error);
    expect(FakeIntersectionObserver.last.observed).toEqual([]);
  });

  it('leaves an observer already dropped alone when a trigger watching no element is disarmed', () => {
    const first = arm(['visible'], []);
    const second = arm(['visible'], []);
    const observer = FakeIntersectionObserver.last;

    first.disarm();
    expect(observer.disconnected).toBe(true);
    observer.disconnected = false;
    second.disarm();

    expect(observer.disconnected).toBe(false);
  });

  it('fires interaction at the first event on one of the elements, then stops listening', () => {
    const element = document.body.appendChild(document.createElement('button'));
    const fire = vi.fn();

    arm(['interaction'], [element], fire);
    element.dispatchEvent(new Event('focusin'));
    element.dispatchEvent(new Event('click'));

    expect(fire).toHaveBeenCalledOnce();
  });

  it('fires interaction once the listeners inside the element have handled the event', () => {
    const element = document.body.appendChild(document.createElement('div'));
    const button = element.appendChild(document.createElement('button'));
    const order = new Array<string>();
    button.addEventListener('click', () => order.push('handler'));

    arm(['interaction'], [element], () => order.push('fire'));
    button.dispatchEvent(new Event('click', { bubbles: true }));

    expect(order).toEqual(['handler', 'fire']);
  });

  it('fires once, at the first trigger firing, disarming the other ones, and nothing once disarmed', () => {
    const element = document.body.appendChild(document.createElement('button'));
    const fire = vi.fn();

    arm(['interaction', 'load'], [element], fire);
    element.click();
    vi.runAllTimers();
    expect(fire).toHaveBeenCalledOnce();

    arm(['interaction', 'load'], [element], fire).disarm();
    element.click();
    vi.runAllTimers();
    expect(fire).toHaveBeenCalledOnce();
  });
});

describe('whenUsed', () => {
  /**
   * Presses a key on an element, or releases it.
   */
  const press = (element: Element, key: string, type = 'keydown') => element.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, composed: true }));

  /**
   * Waits for one of the elements to be used, in place of a list of triggers.
   */
  const use = (element: Element) => {
    const fire = vi.fn();
    const list = new ArmedTriggers(fire, undefined);
    list.add(whenUsed([element], list));
    return { fire, list };
  };

  it.each(['click', 'input', 'change', 'submit'])('fires the list once at the %s of an element, in a task of its own, then stops listening', type => {
    const element = document.createElement('form');
    const { fire } = use(element);

    element.dispatchEvent(new Event(type));
    element.dispatchEvent(new Event(type));
    expect(fire).not.toHaveBeenCalled();
    vi.runAllTimers();
    element.dispatchEvent(new Event(type));
    vi.runAllTimers();

    expect(fire).toHaveBeenCalledOnce();
  });

  it.each([['Enter', 'keydown', 'keyup'], [' ', 'keyup', 'keydown']])('fires at the key "%s" on an element giving no click for it, at its %s as a button, not at its %s, another key nor the focus', (key, type, other) => {
    const element = document.createElement('div');
    const { fire } = use(element);

    element.dispatchEvent(new Event('focusin'));
    press(element, 'Tab', type);
    press(element, key, other);
    vi.runAllTimers();
    expect(fire).not.toHaveBeenCalled();
    press(element, key, type);
    vi.runAllTimers();

    expect(fire).toHaveBeenCalledOnce();
  });

  it('fires at a key on a form whatever the names of its fields', () => {
    const form = document.createElement('form');
    for (const name of ['matches', 'addEventListener', 'isContentEditable']) {
      Object.defineProperty(form, name, { configurable: true, value: document.createElement('input') });
    }
    const { fire } = use(form);

    press(form, 'Enter', 'keydown');
    vi.runAllTimers();

    expect(fire).toHaveBeenCalledOnce();
  });

  it('fires also when the listener of an element stops the event', () => {
    const element = document.createElement('div');
    const button = element.appendChild(document.createElement('button'));
    button.addEventListener('click', event => event.stopPropagation());
    const { fire } = use(element);

    button.click();
    vi.runAllTimers();

    expect(fire).toHaveBeenCalledOnce();
  });

  it('waits for the replay of an event on a component still waiting to hydrate', () => {
    const element = document.createElement('div');
    let waits = true;
    const component = Object.assign(element.appendChild(document.createElement('x-waiting')), { [WAITS_FOR_HYDRATION]: () => waits });
    const { fire } = use(element);

    component.click();
    vi.runAllTimers();
    expect(fire).not.toHaveBeenCalled();
    waits = false;
    component.click();
    vi.runAllTimers();

    expect(fire).toHaveBeenCalledOnce();
  });

  it('waits for the event a control answers the key with, the one inside a component too', () => {
    const element = document.createElement('div');
    const button = element.appendChild(document.createElement('x-button')).attachShadow({ mode: 'open' }).appendChild(document.createElement('button'));
    const editable = element.appendChild(document.createElement('p'));
    Object.defineProperty(editable, 'isContentEditable', { value: true });
    document.body.append(element);
    const { fire } = use(element);

    press(button, 'Enter');
    press(editable, ' ', 'keyup');
    vi.runAllTimers();

    expect(fire).not.toHaveBeenCalled();
  });

  it('fires nothing once the list is disarmed, between the event and its task too', () => {
    const element = document.createElement('div');
    const { fire, list } = use(element);

    element.click();
    list.disarm();
    element.click();
    vi.runAllTimers();

    expect(fire).not.toHaveBeenCalled();
  });
});

describe('toIdle', () => {
  it('waits for the browser to be idle in place of a trigger watching elements, keeping the others', () => {
    expect((['visible', 'interaction', 'hover', 'load', 'idle', 'never'] as const).map(toIdle)).toEqual(['idle', 'idle', 'idle', 'load', 'idle', 'never']);
    expect(toIdle({ kind: 'visible', options: { threshold: 1 } })).toBe('idle');
  });

  it('keeps the triggers naming the element they watch, and the ones watching none', () => {
    const triggers = [
      { kind: 'hover', target: () => document.body },
      { kind: 'idle', timeout: 1 },
      { kind: 'timer', delay: 1 }
    ] as const;

    expect(triggers.map(toIdle)).toEqual(triggers);
  });
});

describe('watchedTriggers', () => {
  it('keeps the triggers when there are elements to watch, and waits for the browser to be idle in place of the ones watching them otherwise', () => {
    const triggers = ['visible', 'load'] as const;

    expect(watchedTriggers(triggers, [document.createElement('p')])).toBe(triggers);
    expect(watchedTriggers(triggers, [])).toEqual(['idle', 'load']);
  });
});

describe('recordEvents', () => {
  it('records the events on the targets, stopping them, preventing a submit, until it is stopped', () => {
    const form = document.body.appendChild(document.createElement('form'));
    form.setAttribute('data-xd-submit', '');
    const button = form.appendChild(document.createElement('button'));
    button.type = 'button';
    const onClick = vi.fn();
    button.addEventListener('click', onClick);
    const onEvent = vi.fn();

    const recorded = recordEvents([form], onEvent);
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

    expect(onClick).not.toHaveBeenCalled();
    expect(onEvent).toHaveBeenCalledTimes(2);
    expect(recorded.events.map(({ event, target }) => [event.type, target, event.defaultPrevented])).toEqual([['submit', form, true], ['click', button, false]]);

    recorded.stop();
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(recorded.events).toHaveLength(2);
  });

  it('leaves the submit of a plain form alone, which no template listens to: it submits as without the runtime', () => {
    const parent = document.body.appendChild(document.createElement('div'));
    const form = parent.appendChild(document.createElement('form'));
    const onSubmit = vi.fn();
    form.addEventListener('submit', onSubmit);
    const onEvent = vi.fn();

    const recorded = recordEvents([parent], onEvent);
    const submit = new Event('submit', { cancelable: true, bubbles: true });
    form.dispatchEvent(submit);

    expect(submit.defaultPrevented).toBe(false);
    expect(onSubmit).toHaveBeenCalledOnce();
    expect(onEvent).not.toHaveBeenCalled();
    expect(recorded.events).toEqual([]);
    recorded.stop();
  });

  it('records the events that are not composed in the shadow roots of the components the content holds, at any depth', () => {
    const parent = document.body.appendChild(document.createElement('div'));
    const outer = parent.appendChild(document.createElement('x-outer'));
    const inner = outer.attachShadow({ mode: 'open' }).appendChild(document.createElement('p')).appendChild(document.createElement('x-inner'));
    const form = inner.attachShadow({ mode: 'open' }).appendChild(document.createElement('form'));
    form.setAttribute('data-xd-submit', '');
    const select = form.appendChild(document.createElement('select'));
    const onChange = vi.fn();
    select.addEventListener('change', onChange);
    const onEvent = vi.fn();

    const recorded = recordEvents([parent], onEvent);
    select.dispatchEvent(new Event('change', { bubbles: true }));
    const submit = new Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(submit);
    outer.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));

    expect(onChange).not.toHaveBeenCalled();
    expect(submit.defaultPrevented).toBe(true);
    expect(onEvent).toHaveBeenCalledTimes(3);
    expect(recorded.events.map(({ event, target }) => [event.type, target])).toEqual([['change', select], ['submit', form], ['click', outer]]);
    recorded.stop();
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(onChange).toHaveBeenCalledOnce();
  });

  it('listens on a shadow root only to the events that may stop there, the others reaching the element holding it first', () => {
    const outer = document.body.appendChild(document.createElement('x-outer'));
    const root = outer.attachShadow({ mode: 'open' });
    const button = root.appendChild(document.createElement('button'));
    const onElement = vi.spyOn(outer, 'addEventListener');
    const onRoot = vi.spyOn(root, 'addEventListener');
    const offRoot = vi.spyOn(root, 'removeEventListener');

    const recorded = recordEvents([outer], vi.fn());
    expect(onElement.mock.calls.map(([name]) => name)).toEqual(['click', 'dblclick', 'input', 'change', 'submit', 'keydown', 'keyup', 'focusin', 'focusout', 'toggle', 'close']);
    expect(onRoot.mock.calls.map(([name]) => name)).toEqual(['change', 'submit', 'focusin', 'focusout', 'toggle', 'close']);

    button.click();
    button.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    button.dispatchEvent(new Event('toggle'));
    expect(recorded.events.map(({ event, target }) => [event.type, target])).toEqual([['click', button], ['focusin', button], ['toggle', button]]);
    recorded.stop();
    expect(offRoot.mock.calls).toEqual(onRoot.mock.calls);
  });

  it('records the events of the components in a form with fields named like the members leading to them, which the browser gives in place of those', () => {
    const form = document.body.appendChild(document.createElement('form'));
    const select = form.appendChild(document.createElement('x-select')).attachShadow({ mode: 'open' }).appendChild(document.createElement('select'));
    // happy-dom keeps the members of the form
    for (const name of ['children', 'firstElementChild', 'nextElementSibling', 'shadowRoot']) {
      Object.defineProperty(form, name, { configurable: true, value: document.createElement('input') });
    }

    const recorded = recordEvents([form], vi.fn());
    select.dispatchEvent(new Event('change', { bubbles: true }));

    expect(recorded.events.map(({ target }) => target)).toEqual([select]);
    recorded.stop();
  });
});

describe('isInteraction', () => {
  it('tells what the user did from the events telling what it opened or closed, recorded without firing interaction', async () => {
    const details = document.body.appendChild(document.createElement('details'));
    const onEvent = vi.fn();
    const recorded = recordEvents([details], onEvent);
    details.dispatchEvent(new Event('toggle'));
    details.dispatchEvent(new Event('close'));
    expect(onEvent).not.toHaveBeenCalled();
    details.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onEvent).toHaveBeenCalledOnce();
    expect(recorded.events.map(isInteraction)).toEqual([false, false, true]);
    const onToggle = vi.fn();
    details.addEventListener('toggle', onToggle);

    replayEvents(recorded);
    await replays();

    expect(onToggle).toHaveBeenCalledOnce();
  });
});

describe('replayEvents', () => {
  it('replays each event once what the one before scheduled ran, none on a control disabled meanwhile', async () => {
    const parent = document.body.appendChild(document.createElement('div'));
    parent.innerHTML = '<button><b></b></button><form data-xd-submit><button></button></form><a></a>';
    const [button, send] = parent.querySelectorAll('button');
    const inner = parent.querySelector('b')!;
    const form = parent.querySelector('form')!;
    const link = parent.querySelector('a')!;
    const recorded = recordEvents([parent], () => undefined);
    for (const target of [inner, inner, button, link, link]) {
      target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }

    form.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter: send }));
    form.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter: send }));
    form.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true }));
    const calls = new Array<string>();
    button.addEventListener('click', () => {
      calls.push('click');
      queueMicrotask(() => button.disabled = true);
    });
    link.addEventListener('click', () => calls.push('link'));
    form.addEventListener('submit', () => {
      calls.push('submit');
      queueMicrotask(() => send.disabled = true);
    });

    replayEvents(recorded);
    await replays();

    expect(calls).toEqual(['click', 'link', 'link', 'submit', 'submit']);
  });

  it('keeps the submit of a form whose field has the name of a method', () => {
    const form = document.body.appendChild(document.createElement('form'));
    form.setAttribute('data-xd-submit', '');
    Object.defineProperty(form, 'hasAttribute', { configurable: true, value: document.createElement('input') });
    const recorded = recordEvents([form], () => undefined);
    const submit = new Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(submit);
    expect(submit.defaultPrevented).toBe(true);
    expect(recorded.events).toHaveLength(1);
    recorded.stop();
  });

  it('stops recording and replays the events on their targets still in the document, their default action prevented', async () => {
    const parent = document.body.appendChild(document.createElement('div'));
    const button = parent.appendChild(document.createElement('button'));
    const removed = parent.appendChild(document.createElement('input'));
    const recorded = recordEvents([parent], () => undefined);
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 4 }));
    removed.dispatchEvent(new Event('input', { bubbles: true }));
    removed.remove();
    const replayed = new Array<Event>();
    parent.addEventListener('click', event => replayed.push(event));
    parent.addEventListener('input', event => replayed.push(event));

    replayEvents(recorded);
    await replays();

    expect(replayed).toHaveLength(1);
    expect(replayed[0]).toBeInstanceOf(MouseEvent);
    expect((replayed[0] as MouseEvent).clientX).toBe(4);
    expect(replayed[0].defaultPrevented).toBe(true);
    expect((replayed[0] as Event & { [_REPLAYED_KEY]?: true })[_REPLAYED_KEY]).toBe(true);
    expect(recorded.events).toHaveLength(0);
    button.click();
    expect(replayed).toHaveLength(2);
    expect(replayed[1].defaultPrevented).toBe(false);
    expect(_REPLAYED_KEY in replayed[1]).toBe(false);
  });

  it('replays the click of a checkbox with the state the user gave it, which it keeps', async () => {
    const parent = document.body.appendChild(document.createElement('div'));
    parent.innerHTML = '<input type="checkbox"><input type="checkbox" checked><input type="radio">';
    const inputs = Array.from(parent.querySelectorAll('input'));
    const recorded = recordEvents([parent], () => undefined);
    for (const input of inputs) {
      input.click();
    }

    // Dispatched by other code, it toggles nothing
    inputs[0].dispatchEvent(new Event('click', { bubbles: true }));
    const read = () => inputs.map(input => input.checked);
    expect(read()).toEqual([true, false, true]);
    const seen = new Array<boolean>();
    parent.addEventListener('click', event => seen.push((event.target as HTMLInputElement).checked));

    replayEvents(recorded);
    await replays();

    expect(seen).toEqual([true, false, true, true]);
    expect(read()).toEqual([true, false, true]);
  });

  it('replays a keyboard event with its key, its code and its modifiers, which the listeners of the key events test', async () => {
    const input = document.body.appendChild(document.createElement('input'));
    const recorded = recordEvents([input], () => undefined);
    input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter', code: 'NumpadEnter', ctrlKey: true }));
    const keys = new Array<string>();
    input.addEventListener('keydown', event => _isKey(event, 'enter', KEY_MODIFIERS.control) && _isKey(event, 'numpadenter', KEY_MODIFIERS.control, true) && keys.push(event.key));

    replayEvents(recorded);
    await replays();

    expect(keys).toEqual(['Enter']);
  });

  it('replays a key the input method took as one, which the listeners of the key events refuse', async () => {
    const input = document.body.appendChild(document.createElement('input'));
    const recorded = recordEvents([input], () => undefined);
    input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter', keyCode: 229 }));
    const matches = new Array<boolean>();
    input.addEventListener('keydown', event => matches.push(_isKey(event, 'enter', 0)));

    replayEvents(recorded);
    await replays();

    expect(matches).toEqual([false]);
  });
});

describe('deferElementHydration', () => {
  it('starts nothing for an element declaring no trigger', () => {
    const start = vi.fn();

    expect(deferElementHydration(document.createElement('x-a'), start)).toBe(false);
    vi.runAllTimers();
    expect(start).not.toHaveBeenCalled();
  });

  it('records the events on the element and on its shadow root until its trigger fires, then starts it, removing the trigger, once', async () => {
    const element = document.body.appendChild(document.createElement('x-a'));
    element.setAttribute('data-xd-hydrate', 'load');
    const inner = element.attachShadow({ mode: 'open' }).appendChild(document.createElement('button'));
    const start = vi.fn();

    expect(waitedForTrigger(element)).toBe(false);
    expect(deferElementHydration(element, start)).toBe(true);
    expect(deferElementHydration(element, start)).toBe(true);
    inner.click();
    vi.runAllTimers();

    expect(start).toHaveBeenCalledOnce();
    expect(element.hasAttribute('data-xd-hydrate')).toBe(false);
    expect(waitedForTrigger(element)).toBe(true);
    const replayed = vi.fn();
    inner.addEventListener('click', replayed);
    replayElementEvents(element);
    // The blocks hydrated with the element arm their triggers first
    expect(replayed).not.toHaveBeenCalled();
    await replays();
    expect(replayed).toHaveBeenCalledOnce();
    expect(waitedForTrigger(element)).toBe(false);
    replayElementEvents(element);
    await replays();
    expect(replayed).toHaveBeenCalledOnce();
  });

  it('starts an element waiting for an interaction at the first event on it, recorded to be replayed', async () => {
    const element = document.body.appendChild(document.createElement('x-a'));
    element.setAttribute('data-xd-hydrate', 'interaction');
    const start = vi.fn();

    deferElementHydration(element, start);
    vi.runAllTimers();
    expect(start).not.toHaveBeenCalled();
    element.click();
    element.click();

    expect(start).toHaveBeenCalledOnce();
    const replayed = vi.fn();
    element.addEventListener('click', replayed);
    replayElementEvents(element);
    await replays();
    expect(replayed).toHaveBeenCalledTimes(2);
  });

  it('starts an element waiting for hover when the focus enters it, recording the event before it is stopped, to be replayed', async () => {
    const element = document.body.appendChild(document.createElement('x-a'));
    element.setAttribute('data-xd-hydrate', 'hover');
    const inner = element.attachShadow({ mode: 'open' }).appendChild(document.createElement('input'));
    const start = vi.fn();

    deferElementHydration(element, start);
    inner.dispatchEvent(new Event('focusin', { bubbles: true, composed: true }));

    expect(start).toHaveBeenCalledOnce();
    const replayed = vi.fn();
    inner.addEventListener('focusin', replayed);
    replayElementEvents(element);
    await replays();
    expect(replayed).toHaveBeenCalledOnce();
  });

  it('keeps an element declaring never waiting for good, without recording its events', () => {
    const element = document.body.appendChild(document.createElement('x-a'));
    element.setAttribute('data-xd-hydrate', 'never');
    const start = vi.fn();
    const clicks = vi.fn();
    element.addEventListener('click', clicks);

    expect(deferElementHydration(element, start)).toBe(true);
    vi.runAllTimers();
    element.click();

    expect(start).not.toHaveBeenCalled();
    expect(clicks).toHaveBeenCalledOnce();
    expect(waitedForTrigger(element)).toBe(false);
    expect(element.getAttribute('data-xd-hydrate')).toBe('never');
  });

  it('hydrates at once, with a warning in development, an element declaring a trigger nothing waits for, leaving out one not defined yet', async () => {
    // Fresh modules: nothing installed what waits for the triggers yet
    vi.resetModules();
    const { _enableHydrateTriggers: enable, deferElementHydration: defer } = await import('./hydration-triggers.util');
    const { WAITS_FOR_HYDRATION } = await import('../../costants');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const element = document.body.appendChild(document.createElement('x-a'));
    element.setAttribute('data-xd-hydrate', 'visible');

    expect(defer(element, () => undefined)).toBe(false);
    expect(warn).not.toHaveBeenCalled();
    Object.assign(element, { [WAITS_FOR_HYDRATION]: () => true });
    expect(defer(element, () => undefined)).toBe(false);
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^Xaendar: <x-a> declares ssr: \{ hydrate: 'visible' \}, but nothing installed what waits for it, so it hydrates at once: /));
    element.setAttribute('data-xd-hydrate', 'timer');
    enable();
    expect(defer(element, () => undefined)).toBe(true);
    warn.mockRestore();
  });

  it('installs nothing in an application not rendered on the server, whose elements wait for no trigger', async () => {
    vi.stubGlobal('__XAENDAR_HYDRATION__', false);
    vi.resetModules();
    const { _enableHydrateTriggers: enable, deferElementHydration: defer } = await import('./hydration-triggers.util');
    vi.unstubAllGlobals();
    const element = document.body.appendChild(document.createElement('x-a'));
    element.setAttribute('data-xd-hydrate', 'timer');

    enable();
    expect(defer(element, () => undefined)).toBe(false);
  });

  it('stops waiting for the trigger of an element cancelled, no longer observed nor recording, and waits for it again once deferred again', () => {
    const element = document.body.appendChild(document.createElement('x-a'));
    element.setAttribute('data-xd-hydrate', 'visible');
    const start = vi.fn();

    deferElementHydration(element, start);
    const observer = FakeIntersectionObserver.last;
    expect(observer.observed).toEqual([element]);
    element.click();
    cancelElementHydration(element);
    cancelElementHydration(element);

    expect(observer.observed).toEqual([]);
    expect(waitedForTrigger(element)).toBe(false);
    const clicks = vi.fn();
    element.addEventListener('click', clicks);
    element.click();
    expect(clicks).toHaveBeenCalledOnce();

    deferElementHydration(element, start);
    expect(FakeIntersectionObserver.last.observed).toEqual([element]);
    FakeIntersectionObserver.last.intersect([element, true]);
    expect(start).toHaveBeenCalledOnce();
  });

  it('cancels nothing for an element waiting for an interaction once it started', () => {
    const element = document.body.appendChild(document.createElement('x-a'));
    element.setAttribute('data-xd-hydrate', 'interaction');
    const start = vi.fn();

    deferElementHydration(element, start);
    element.click();
    cancelElementHydration(element);

    expect(start).toHaveBeenCalledOnce();
    expect(waitedForTrigger(element)).toBe(true);
  });

  describe('the events of the contract', () => {
    /**
     * Leaves on the page the contract of a click on an element, as the script of the page does.
     */
    const recordClick = (element: Element) => {
      const stop = vi.fn();
      const path = [element, element.parentNode!, document, window];
      window[_EVENT_CONTRACT_KEY] ??= { events: [], stops: [stop], add: () => undefined };
      window[_EVENT_CONTRACT_KEY].events.push({ event: new MouseEvent('click', { bubbles: true, composed: true }), target: element, path });
      return stop;
    };

    it('fires interaction for an event of the contract, once the element is done connecting, replaying it', async () => {
      vi.useRealTimers();
      const element = document.body.appendChild(document.createElement('x-a'));
      element.setAttribute('data-xd-hydrate', 'interaction');
      const stop = recordClick(element);
      const start = vi.fn();

      deferElementHydration(element, start);

      expect(stop).toHaveBeenCalledOnce();
      expect(start).not.toHaveBeenCalled();
      await Promise.resolve();
      expect(start).toHaveBeenCalledOnce();

      const replayed = vi.fn();
      element.addEventListener('click', replayed);
      replayElementEvents(element);
      await replays();
      expect(replayed).toHaveBeenCalledOnce();
      vi.useFakeTimers();
    });

    it('waits for the other triggers keeping the events of the contract, replayed with the ones that follow', async () => {
      const element = document.body.appendChild(document.createElement('x-a'));
      element.setAttribute('data-xd-hydrate', 'idle');
      recordClick(element);
      const start = vi.fn();

      deferElementHydration(element, start);
      element.click();
      vi.runAllTimers();

      expect(start).toHaveBeenCalledOnce();
      const replayed = vi.fn();
      element.addEventListener('click', replayed);
      replayElementEvents(element);
      await replays();
      expect(replayed).toHaveBeenCalledTimes(2);
    });

    it('replays the events of the contract at the end of a hydration, in their order, dropping the ones on a node that no longer exists', async () => {
      vi.useRealTimers();
      const first = document.body.appendChild(document.createElement('x-a'));
      const second = document.body.appendChild(document.createElement('x-b'));
      const removed = document.body.appendChild(document.createElement('x-c'));
      const stop = recordClick(first);
      recordClick(removed);
      recordClick(second);
      removed.remove();
      const order = new Array<string>();
      document.body.addEventListener('click', event => order.push((event.target as Element).localName), { once: false });

      replayContractEvents();
      replayContractEvents();
      expect(stop).toHaveBeenCalledOnce();
      expect(order).toEqual([]);
      await replays();

      expect(order).toEqual(['x-a', 'x-b']);
      vi.useFakeTimers();
    });

    it('keeps the events going through an element still waiting to hydrate until it has', async () => {
      vi.useRealTimers();
      const element = document.body.appendChild(document.createElement('x-a'));
      let waits = true;
      Object.assign(element, { [WAITS_FOR_HYDRATION]: () => waits });
      recordClick(element);
      const replayed = vi.fn();
      element.addEventListener('click', replayed);

      replayContractEvents();
      await replays();
      expect(replayed).not.toHaveBeenCalled();

      waits = false;
      replayContractEvents();
      await replays();
      expect(replayed).toHaveBeenCalledOnce();
      vi.useFakeTimers();
    });

    it('takes the events of the contract that are not composed in the shadow root of a component the element holds', async () => {
      vi.useRealTimers();
      const element = document.body.appendChild(document.createElement('x-a'));
      element.setAttribute('data-xd-hydrate', 'idle');
      const inner = element.attachShadow({ mode: 'open' }).appendChild(document.createElement('x-inner'));
      const innerRoot = inner.attachShadow({ mode: 'open' });
      const select = innerRoot.appendChild(document.createElement('select'));
      window[_EVENT_CONTRACT_KEY] = { events: [{ event: new Event('change', { bubbles: true }), target: select, path: [select, innerRoot] }], stops: [], add: () => undefined };
      const replayed = vi.fn();
      select.addEventListener('change', replayed);

      deferElementHydration(element, () => undefined);
      replayContractEvents();
      await replays();
      expect(replayed).not.toHaveBeenCalled();

      replayElementEvents(element);
      await replays();
      expect(replayed).toHaveBeenCalledOnce();
      vi.useFakeTimers();
    });

    it('keeps an event that is not composed until the components holding the shadow root it stopped at have hydrated', async () => {
      vi.useRealTimers();
      const element = document.body.appendChild(document.createElement('div')).appendChild(document.createElement('x-a'));
      let waits = true;
      Object.assign(element, { [WAITS_FOR_HYDRATION]: () => waits });
      const inner = element.attachShadow({ mode: 'open' }).appendChild(document.createElement('x-inner'));
      const innerRoot = inner.attachShadow({ mode: 'open' });
      const select = innerRoot.appendChild(document.createElement('select'));
      window[_EVENT_CONTRACT_KEY] = { events: [{ event: new Event('change', { bubbles: true }), target: select, path: [select, innerRoot] }], stops: [], add: () => undefined };
      const replayed = vi.fn();
      select.addEventListener('change', replayed);

      replayContractEvents();
      await replays();
      expect(replayed).not.toHaveBeenCalled();

      waits = false;
      replayContractEvents();
      await replays();
      expect(replayed).toHaveBeenCalledOnce();
      vi.useFakeTimers();
    });

    it('leaves the other events of the contract to the replay when an element takes its own', async () => {
      vi.useRealTimers();
      const element = document.body.appendChild(document.createElement('x-a'));
      const other = document.body.appendChild(document.createElement('x-b'));
      element.setAttribute('data-xd-hydrate', 'idle');
      recordClick(element);
      recordClick(other);
      const replayed = vi.fn();
      other.addEventListener('click', replayed);

      deferElementHydration(element, () => undefined);
      replayContractEvents();
      await replays();

      expect(replayed).toHaveBeenCalledOnce();
      vi.useFakeTimers();
    });

    it('replays an event its class cannot construct again as an Event of its type, and the ones following it', async () => {
      vi.useRealTimers();
      class StrictEvent extends Event {
        constructor(type: string, init?: EventInit) {
          if (init) {
            throw new TypeError('Illegal constructor');
          }

          super(type, { bubbles: true });
        }
      }

      const [first, strict, last] = ['x-a', 'x-b', 'x-c'].map(tag => document.body.appendChild(document.createElement(tag)));
      recordClick(first);
      window[_EVENT_CONTRACT_KEY]!.events.push({ event: new StrictEvent('touchstart'), target: strict, path: [strict, document.body, document, window] });
      recordClick(last);
      const order = new Array<string>();
      document.body.addEventListener('click', event => order.push((event.target as Element).localName));
      strict.addEventListener('touchstart', event => order.push(`${event.type}:${event.constructor.name}`));

      replayContractEvents();
      await replays();

      expect(order).toEqual(['x-a', 'touchstart:Event', 'x-c']);
      vi.useFakeTimers();
    });

    it('replays each event once when a replayed event hydrates a component, which replays the events of the contract', async () => {
      vi.useRealTimers();
      const [first, second] = ['x-a', 'x-b'].map(tag => document.body.appendChild(document.createElement(tag)));
      recordClick(first);
      recordClick(second);
      const replayed = vi.fn();
      first.addEventListener('click', () => replayContractEvents());
      second.addEventListener('click', replayed);

      replayContractEvents();
      await replays();

      expect(replayed).toHaveBeenCalledOnce();
      vi.useFakeTimers();
    });

    it('replays an event kept for an element that a later event of the same replay hydrates', async () => {
      vi.useRealTimers();
      const [waiting, trigger] = ['x-a', 'x-b'].map(tag => document.body.appendChild(document.createElement(tag)));
      let waits = true;
      Object.assign(waiting, { [WAITS_FOR_HYDRATION]: () => waits });
      recordClick(waiting);
      recordClick(trigger);
      const replayed = vi.fn();
      waiting.addEventListener('click', replayed);
      trigger.addEventListener('click', () => {
        waits = false;
        replayContractEvents();
      });

      replayContractEvents();
      await replays();

      expect(replayed).toHaveBeenCalledOnce();
      vi.useFakeTimers();
    });

    it('replays to the listeners outside an event going through components that stay plain HTML for good, waiting for the ones around them', async () => {
      vi.useRealTimers();
      const outer = document.body.appendChild(document.createElement('x-outer'));
      let outerWaits = true;
      Object.assign(outer, { [WAITS_FOR_HYDRATION]: () => outerWaits });
      const never = outer.appendChild(document.createElement('x-never'));
      never.setAttribute('data-xd-hydrate', 'never');
      const inert = outer.appendChild(document.createElement('section'));
      keepInert([inert]);
      const targets = [never.attachShadow({ mode: 'open' }), inert].map(parent => {
        const target = parent.appendChild(document.createElement('x-inner'));
        Object.assign(target, { [WAITS_FOR_HYDRATION]: () => true });
        return target;
      });
      const path = (target: Element) => {
        const nodes = new Array<EventTarget>();
        for (let node: Node | null = target; node; node = node.parentNode ?? (node as ShadowRoot).host ?? null) {
          nodes.push(node);
        }

        return [...nodes, window];
      };
      window[_EVENT_CONTRACT_KEY] = { events: targets.map(target => ({ event: new MouseEvent('click', { bubbles: true, composed: true }), target, path: path(target) })), stops: [], add: () => undefined };
      const clicks = vi.fn();
      document.body.addEventListener('click', clicks);

      replayContractEvents();
      await Promise.resolve();
      expect(clicks).not.toHaveBeenCalled();

      outerWaits = false;
      replayContractEvents();
      await replays();
      expect(clicks).toHaveBeenCalledTimes(2);
      vi.useFakeTimers();
    });

    it('does nothing in a page without the contract', () => {
      expect(() => replayContractEvents()).not.toThrow();
    });
  });

  it('records the events of the shadow roots of a part of a streamed page swapped inside the content, until it stops', () => {
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    const content = document.body.appendChild(document.createElement('div'));
    const swap = (parent: Element) => {
      const marker = parent.appendChild(document.createComment(''));
      const host = parent.appendChild(document.createElement('div'));
      const input = host.attachShadow({ mode: 'open' }).appendChild(document.createElement('input'));
      document.dispatchEvent(new CustomEvent(_STREAM_EVENT, { detail: { marker, removed: [], added: [document.createTextNode(''), host] } }));
      return input;
    };
    const recorded = recordEvents([content], () => undefined);

    // Not composed, the event never leaves its shadow root
    swap(content).dispatchEvent(new Event('change', { bubbles: true }));
    swap(document.body).dispatchEvent(new Event('change', { bubbles: true }));
    expect(recorded.events).toHaveLength(1);

    recorded.stop();
    swap(content).dispatchEvent(new Event('change', { bubbles: true }));
    expect(recorded.events).toHaveLength(1);
    document.body.replaceChildren();
  });

  it('replays nothing for an element that waited for no trigger', () => {
    expect(() => replayElementEvents(document.createElement('x-a'))).not.toThrow();
  });
});
