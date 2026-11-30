import { describe, expect, it, vi } from 'vitest';
import type { EventHost } from '../../types/event/event-host.type';
import type { HostListenerBinding } from '../../types/host/host-listener-binding.type';
import type { SharedHostListener } from '../shared-host-listener/shared-host-listener';
import { SharedHostListenerRun } from './shared-host-listener-run';

describe('SharedHostListenerRun', () => {
  it('holds its owner and its listener, outside of the entries of the shared listener until it joins them', () => {
    const owner = {} as EventHost;
    const binding = { name: 'resize' } as HostListenerBinding;
    const run = new SharedHostListenerRun(owner, binding, {} as SharedHostListener);

    expect(run.owner).toBe(owner);
    expect(run.binding).toBe(binding);
    expect(run.index).toBe(-1);
  });

  it('leaves the shared listener when it is disposed', () => {
    const shared = { remove: vi.fn() };
    const run = new SharedHostListenerRun({} as EventHost, {} as HostListenerBinding, shared as unknown as SharedHostListener);

    run.dispose();

    expect(shared.remove).toHaveBeenCalledExactlyOnceWith(run);
  });
});
