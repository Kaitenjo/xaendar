// @vitest-environment happy-dom
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { EventHost } from '../../types/event/event-host.type';
import type { HostListenerBinding } from '../../types/host/host-listener-binding.type';
import { reportError } from '../../utils/report-error/report-error.util';
import { SharedHostListenerRun } from '../shared-host-listener-run/shared-host-listener-run';
import { SharedHostListener } from './shared-host-listener';

vi.mock('../../utils/report-error/report-error.util', () => ({ reportError: vi.fn() }));

/**
 * The entries each test adds, removed once it is done so that the next one starts without listeners.
 */
const added = new Array<SharedHostListenerRun>();

/**
 * Creates the listener of an event of the window, or of the given target, calling `handle` of its owners.
 */
function createBinding(name: string, binding: Partial<HostListenerBinding> = {}): HostListenerBinding {
  return Object.assign({ name, target: 'window', options: undefined, read: (owner: EventHost) => (owner as unknown as { handle: () => void }).handle }, binding) as HostListenerBinding;
}

/**
 * Makes an owner listen through the shared listener of a binding, its `handle` running the given function.
 */
function listen(binding: HostListenerBinding, handle: (event: Event) => void = () => undefined): SharedHostListenerRun {
  const shared = SharedHostListener.of(binding);
  const run = new SharedHostListenerRun({ handle } as unknown as EventHost, binding, shared);
  shared.add(run);
  added.push(run);
  return run;
}

afterEach(() => {
  for (let i = 0; i < added.length; i++) {
    added[i].dispose();
  }

  added.length = 0;
  vi.restoreAllMocks();
});

beforeAll(() => loadSignals());

describe('SharedHostListener', () => {
  it('is one for a target, an event, a phase and a passive option, whatever listener names them', () => {
    const shared = SharedHostListener.of(createBinding('of'));

    expect(SharedHostListener.of(createBinding('of'))).toBe(shared);
    expect(SharedHostListener.of(createBinding('of', { options: { once: true } }))).toBe(shared);
    expect(SharedHostListener.of(createBinding('of', { options: { capture: true } }))).not.toBe(shared);
    expect(SharedHostListener.of(createBinding('of', { options: { passive: true } }))).not.toBe(shared);
    expect(SharedHostListener.of(createBinding('of', { target: 'document' }))).not.toBe(shared);
    expect(SharedHostListener.of(createBinding('other'))).not.toBe(shared);
  });

  it('listens once its target exists, a visualViewport missing at the first owner', () => {
    const binding = createBinding('resize', { target: 'visualViewport' });
    const viewport = new EventTarget();
    const first = vi.fn();
    const second = vi.fn();
    vi.stubGlobal('visualViewport', undefined);

    listen(binding, first);
    vi.stubGlobal('visualViewport', viewport);
    listen(binding, second);
    viewport.dispatchEvent(new Event('resize'));

    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledOnce();
    for (let i = 0; i < added.length; i++) {
      added[i].dispose();
    }

    added.length = 0;
    viewport.dispatchEvent(new Event('resize'));
    expect(second).toHaveBeenCalledOnce();

    vi.stubGlobal('visualViewport', null);
    listen(binding);
    expect(() => added[0].dispose()).not.toThrow();
    added.length = 0;
    vi.unstubAllGlobals();
  });

  it('gives a listener the shared listener it found for it before', () => {
    const binding = createBinding('cached');

    expect(SharedHostListener.of(binding)).toBe(SharedHostListener.of(binding));
  });

  it('registers one native listener, with the phase and the passive option, while an owner listens', () => {
    const add = vi.spyOn(document, 'addEventListener');
    const remove = vi.spyOn(document, 'removeEventListener');
    const binding = createBinding('native', { target: 'document', options: { capture: true, passive: true } });
    const shared = SharedHostListener.of(binding);

    const first = listen(binding);
    const second = listen(binding);
    expect(add).toHaveBeenCalledExactlyOnceWith('native', shared, { capture: true, passive: true });

    first.dispose();
    expect(remove).not.toHaveBeenCalled();
    second.dispose();
    expect(remove).toHaveBeenCalledExactlyOnceWith('native', shared, { capture: true, passive: true });

    listen(binding);
    expect(add).toHaveBeenCalledTimes(2);
  });

  it('calls the owners in the order they started listening, with the event and themselves as this', () => {
    const binding = createBinding('order');
    const calls = new Array<[unknown, Event]>();
    const first = listen(binding, function (this: unknown, event) { calls.push([this, event]); });
    const second = listen(binding, function (this: unknown, event) { calls.push([this, event]); });

    const event = new Event('order');
    window.dispatchEvent(event);

    expect(calls).toEqual([[first.owner, event], [second.owner, event]]);
  });

  it('no longer calls an owner that left, which may leave twice', () => {
    const binding = createBinding('leave');
    const calls = new Array<string>();
    const first = listen(binding, () => calls.push('first'));
    listen(binding, () => calls.push('second'));

    first.dispose();
    first.dispose();
    window.dispatchEvent(new Event('leave'));

    expect(calls).toEqual(['second']);
  });

  it('calls a listener declaring once a single time, leaving before its call', () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const binding = createBinding('once', { options: { once: true } });
    const calls = new Array<number>();
    const run = listen(binding, () => calls.push(run.index));

    window.dispatchEvent(new Event('once'));
    window.dispatchEvent(new Event('once'));

    expect(calls).toEqual([-1]);
    expect(remove).toHaveBeenCalledOnce();
  });

  it('does not call for an event the owners starting to listen while it is handled', () => {
    const binding = createBinding('join');
    const calls = new Array<string>();
    listen(binding, () => {
      calls.push('first');
      if (calls.length === 1) {
        listen(binding, () => calls.push('late'));
      }
    });

    window.dispatchEvent(new Event('join'));
    expect(calls).toEqual(['first']);

    window.dispatchEvent(new Event('join'));
    expect(calls).toEqual(['first', 'first', 'late']);
  });

  it('does not call an owner that left while the event is handled', () => {
    const binding = createBinding('gone');
    const calls = new Array<string>();
    listen(binding, () => {
      calls.push('first');
      second.dispose();
    });
    const second = listen(binding, () => calls.push('second'));
    listen(binding, () => calls.push('third'));

    window.dispatchEvent(new Event('gone'));

    expect(calls).toEqual(['first', 'third']);
  });

  it('stops the owners not called yet, and the listeners after it, when one stops the immediate propagation', () => {
    const binding = createBinding('stop');
    const calls = new Array<string>();
    const after = vi.fn();
    listen(binding, event => {
      calls.push('first');
      event.stopImmediatePropagation();
    });
    listen(binding, () => calls.push('second'));
    window.addEventListener('stop', after);

    window.dispatchEvent(new Event('stop'));
    window.removeEventListener('stop', after);

    expect(calls).toEqual(['first']);
    expect(after).not.toHaveBeenCalled();
  });

  it('calls every owner when an event stopped by one of them is dispatched again', () => {
    const binding = createBinding('redispatched');
    const calls = new Array<string>();
    let stop = true;
    listen(binding, event => {
      calls.push('first');
      if (stop) {
        event.stopImmediatePropagation();
      }
    });
    listen(binding, () => calls.push('second'));
    const event = new Event('redispatched');
    const shared = SharedHostListener.of(binding);

    // Called by the browser at each dispatch, which clears its own flag (happy-dom does not)
    shared.handleEvent(event);
    stop = false;
    shared.handleEvent(event);

    expect(calls).toEqual(['first', 'first', 'second']);
  });

  it('reports the error a method throws, and calls the others anyway', () => {
    const binding = createBinding('throw');
    const error = new Error('handle');
    const calls = new Array<string>();
    listen(binding, () => {
      throw error;
    });
    listen(binding, () => calls.push('second'));

    window.dispatchEvent(new Event('throw'));

    expect(reportError).toHaveBeenCalledExactlyOnceWith(error);
    expect(calls).toEqual(['second']);
  });

  it('handles an event a method dispatches again, keeping its entries until both are handled', () => {
    const binding = createBinding('again');
    const calls = new Array<string>();
    const first = listen(binding, () => {
      calls.push('first');
      if (calls.length === 1) {
        window.dispatchEvent(new Event('again'));
        first.dispose();
        second.dispose();
      }
    });
    const second = listen(binding, () => calls.push('second'));

    window.dispatchEvent(new Event('again'));
    expect(calls).toEqual(['first', 'first', 'second']);

    const next = listen(binding, () => calls.push('next'));
    expect(next.index).toBe(0);
    window.dispatchEvent(new Event('again'));
    expect(calls).toEqual(['first', 'first', 'second', 'next']);
  });

  it('closes up the holes of the owners that left once they are most of its entries', () => {
    const binding = createBinding('holes');
    const calls = new Array<number>();
    const runs = new Array<SharedHostListenerRun>();
    for (let i = 0; i < 40; i++) {
      runs.push(listen(binding, () => calls.push(i)));
    }

    for (let i = 0; i < 40; i++) {
      if (i !== 5 && i !== 30) {
        runs[i].dispose();
      }
    }

    expect(runs[30].index).toBe(30);
    const last = listen(binding, () => calls.push(40));
    expect([runs[5].index, runs[30].index, last.index]).toEqual([0, 1, 2]);

    window.dispatchEvent(new Event('holes'));
    expect(calls).toEqual([5, 30, 40]);
  });

  it('keeps the holes while an event is handled, which reads its entries by index', () => {
    const binding = createBinding('handled');
    const calls = new Array<number>();
    const runs = new Array<SharedHostListenerRun>();
    runs.push(listen(binding, () => {
      calls.push(0);
      for (let i = 1; i < 40; i++) {
        runs[i].dispose();
      }

      runs.push(listen(binding, () => calls.push(40)));
    }));
    for (let i = 1; i < 40; i++) {
      runs.push(listen(binding, () => calls.push(i)));
    }

    window.dispatchEvent(new Event('handled'));

    expect(calls).toEqual([0]);
    expect(runs[40].index).toBe(40);
  });
});
