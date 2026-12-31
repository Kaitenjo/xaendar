// @vitest-environment happy-dom
import { loadSignals } from '@xaendar/signals';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { EventHost } from '../../types/event/event-host.type';
import type { HostListenerBinding } from '../../types/host/host-listener-binding.type';
import { callHostListener, handlesHostEvent, HostListenerRun } from './host-listener-run';

/**
 * Creates an owner whose `handle` method records its calls, and the listener reading it.
 */
function createListener(binding: Partial<HostListenerBinding> = {}): { owner: EventHost & { handle: ReturnType<typeof vi.fn> }, binding: HostListenerBinding } {
  const owner = { handle: vi.fn() } as unknown as EventHost & { handle: ReturnType<typeof vi.fn> };
  return { owner, binding: Object.assign({ name: 'ping', options: undefined, read: (host: EventHost) => (host as typeof owner).handle }, binding) as HostListenerBinding };
}

/**
 * Tells the key of a filter without modifiers, as the function the decorator keeps next to it.
 */
const isKey: HostListenerBinding['isKey'] = ({ key }, event) => (event as KeyboardEvent).key.toLowerCase() === key;

beforeAll(() => loadSignals());

describe('callHostListener', () => {
  it('calls the method with the owner as this and the event', () => {
    const { owner, binding } = createListener();
    const event = new Event('ping');

    callHostListener(owner, binding, event);

    expect(owner.handle).toHaveBeenCalledExactlyOnceWith(event);
    expect(owner.handle.mock.contexts[0]).toBe(owner);
  });

  it('keeps the signals the method reads out of the effect dispatching the event', () => {
    const { owner, binding } = createListener();
    const open = new Signal.State(true);
    owner.handle.mockImplementation(() => open.get());
    const dispatching = new Signal.Computed(() => callHostListener(owner, binding, new Event('ping')));

    dispatching.get();

    expect(owner.handle.mock.contexts).toEqual([owner]);
    expect(Signal.subtle.introspectSources(dispatching)).toEqual([]);
  });
});

describe('handlesHostEvent', () => {
  it('handles a key event only for its key, and any event of a listener without key', () => {
    const { binding } = createListener({ name: 'keydown', key: { event: 'keydown', key: 'escape', modifiers: 0 }, isKey });

    expect(handlesHostEvent(binding, new KeyboardEvent('keydown', { key: 'Enter' }))).toBe(false);
    expect(handlesHostEvent(binding, new KeyboardEvent('keydown', { key: 'Escape' }))).toBe(true);
    expect(handlesHostEvent(createListener().binding, new Event('ping'))).toBe(true);
  });
});

describe('HostListenerRun', () => {
  it('handles the events of the element it is given to, until it is disposed', () => {
    const { owner, binding } = createListener({ options: { capture: true } });
    const element = document.createElement('div');
    const listener = new HostListenerRun(owner, element, binding);
    element.addEventListener(binding.name, listener, binding.options);

    element.dispatchEvent(new Event('ping'));
    expect(owner.handle).toHaveBeenCalledOnce();

    const remove = vi.spyOn(element, 'removeEventListener');
    listener.dispose();
    expect(remove).toHaveBeenCalledExactlyOnceWith('ping', listener, { capture: true });
    element.dispatchEvent(new Event('ping'));
    expect(owner.handle).toHaveBeenCalledOnce();
  });

  it('calls the method of a key event only for its key, and leaves at the first event of its key when it declares once', () => {
    const { owner, binding } = createListener({ name: 'keydown', options: {}, key: { event: 'keydown', key: 'enter', modifiers: 0 }, isKey, keyOnce: true });
    const element = document.createElement('div');
    element.addEventListener(binding.name, new HostListenerRun(owner, element, binding), binding.options);

    element.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    expect(owner.handle).not.toHaveBeenCalled();
    element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(owner.handle).toHaveBeenCalledOnce();
  });
});
