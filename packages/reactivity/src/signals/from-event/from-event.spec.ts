import { loadSignals } from '@xaendar/signals';
import { describe, expect, it, vi } from 'vitest';
import { effect } from '../effect/effect';
import { fromEvent } from './from-event';

loadSignals();

/**
 * Lets the queued microtasks run.
 */
const settled = (): Promise<void> => new Promise(resolve => setTimeout(resolve));

describe('fromEvent', () => {
  it('holds the last event, listening only while something reads it', async () => {
    const target = new EventTarget();
    const added = vi.spyOn(target, 'addEventListener');
    const removed = vi.spyOn(target, 'removeEventListener');
    const last = fromEvent(target, 'ping');
    expect(last()).toBeUndefined();
    await settled();
    expect(added).not.toHaveBeenCalled();

    const read = vi.fn();
    const dispose = effect(() => read(last()));
    await settled();
    const event = new Event('ping');
    target.dispatchEvent(event);
    await settled();
    expect(read.mock.calls).toEqual([[undefined], [event]]);

    dispose();
    await settled();
    expect(removed).toHaveBeenCalledOnce();
    target.dispatchEvent(new Event('ping'));
    expect(last()).toBe(event);
  });

  it('reads a value at each of several events, of a target given when it starts listening', async () => {
    const target = new EventTarget();
    const give = vi.fn(() => target);
    let online = true;
    const state = fromEvent(give, ['online', 'offline'], () => online);
    expect(state()).toBe(true);
    expect(give).not.toHaveBeenCalled();

    const read = vi.fn();
    const dispose = effect(() => read(state()));
    await settled();
    online = false;
    target.dispatchEvent(new Event('offline'));
    await settled();
    online = true;
    target.dispatchEvent(new Event('online'));
    await settled();
    expect(read.mock.calls).toEqual([[true], [false], [true]]);

    dispose();
    await settled();
    online = false;
    expect(state()).toBe(false);
  });
});
