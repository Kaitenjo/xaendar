import { describe, expect, it, vi } from 'vitest';
import type { TriggerHandle } from '../../types/triggers/trigger-handle.type';
import { ArmedTriggers } from './armed-triggers';

/**
 * Creates what disarms a trigger, recording its calls.
 */
function createHandle(): TriggerHandle & { disarm: ReturnType<typeof vi.fn<TriggerHandle['disarm']>> } {
  return { disarm: vi.fn<TriggerHandle['disarm']>() };
}

describe('ArmedTriggers', () => {
  it('fires once with its argument, disarming its triggers first', () => {
    const order = new Array<string>();
    const handle: TriggerHandle = { disarm: () => order.push('disarm') };
    const argument = {};
    const fire = vi.fn(() => order.push('fire'));
    const armed = new ArmedTriggers(fire, argument);
    armed.add(handle);

    armed.fire();
    armed.fire();

    expect(fire).toHaveBeenCalledExactlyOnceWith(argument);
    expect(order).toEqual(['disarm', 'fire']);
  });

  it('fires at an event, as the listener of its triggers', () => {
    const fire = vi.fn();
    const armed = new ArmedTriggers(fire, 1);

    armed.handleEvent();

    expect(fire).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('disarms each of its triggers once, in the order they were armed, with itself', () => {
    const order = new Array<number>();
    const handles = [createHandle(), createHandle(), createHandle()];
    const armed = new ArmedTriggers(vi.fn(), undefined);
    for (let i = 0; i < handles.length; i++) {
      handles[i].disarm.mockImplementation(() => order.push(i));
      armed.add(handles[i]);
    }

    armed.disarm();
    armed.disarm();

    expect(order).toEqual([0, 1, 2]);
    expect(handles[0].disarm).toHaveBeenCalledExactlyOnceWith(armed);
    expect(handles[0].disarm.mock.contexts[0]).toBe(handles[0]);
  });

  it('disarms a single trigger, and nothing without triggers', () => {
    const handle = createHandle();
    const armed = new ArmedTriggers(vi.fn(), undefined);
    armed.add(handle);

    armed.disarm();
    new ArmedTriggers(vi.fn(), undefined).disarm();

    expect(handle.disarm).toHaveBeenCalledExactlyOnceWith(armed);
  });

  it('fires nothing once disarmed', () => {
    const fire = vi.fn();
    const armed = new ArmedTriggers(fire, undefined);

    armed.disarm();
    armed.fire();

    expect(fire).not.toHaveBeenCalled();
  });
});
