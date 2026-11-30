// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import type { EventHost } from '../../types/event/event-host.type';
import type { HostListenerBinding } from '../../types/host/host-listener-binding.type';
import { callHostListener, HostListenerRun } from './host-listener-run';

/**
 * Creates an owner whose `handle` method records its calls, and the listener reading it.
 */
function createListener(binding: Partial<HostListenerBinding> = {}): { owner: EventHost & { handle: ReturnType<typeof vi.fn> }, binding: HostListenerBinding } {
  const owner = { handle: vi.fn() } as unknown as EventHost & { handle: ReturnType<typeof vi.fn> };
  return { owner, binding: Object.assign({ name: 'ping', options: undefined, read: (host: EventHost) => (host as typeof owner).handle }, binding) as HostListenerBinding };
}

describe('callHostListener', () => {
  it('calls the method with the owner as this and the event', () => {
    const { owner, binding } = createListener();
    const event = new Event('ping');

    callHostListener(owner, binding, event);

    expect(owner.handle).toHaveBeenCalledExactlyOnceWith(event);
    expect(owner.handle.mock.contexts[0]).toBe(owner);
  });

  it('calls the method of a key event only for its key', () => {
    const { owner, binding } = createListener({ name: 'keydown', key: { event: 'keydown', key: 'escape', modifiers: 0 } });

    callHostListener(owner, binding, new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(owner.handle).not.toHaveBeenCalled();

    callHostListener(owner, binding, new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(owner.handle).toHaveBeenCalledOnce();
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
});
