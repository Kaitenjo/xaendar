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

  it('leaves the shared listener while its owner is suspended, and joins it again as it resumes', () => {
    const shared = {
      remove: vi.fn((run: SharedHostListenerRun) => { run.index = -1; }),
      add: vi.fn((run: SharedHostListenerRun) => { run.index = 0; })
    };
    const run = new SharedHostListenerRun({} as EventHost, {} as HostListenerBinding, shared as unknown as SharedHostListener);
    run.index = 3;

    run.suspend();
    expect(shared.remove).toHaveBeenCalledExactlyOnceWith(run);
    expect(run.index).toBe(-2);
    run.suspend();
    expect(shared.remove).toHaveBeenCalledOnce();

    run.resume();
    expect(shared.add).toHaveBeenCalledExactlyOnceWith(run);
    expect(run.index).toBe(0);
    run.resume();
    expect(shared.add).toHaveBeenCalledOnce();
  });

  it('stays out of the shared listener when it left it already, or when it is disposed while suspended', () => {
    const shared = { remove: vi.fn(), add: vi.fn() };
    const run = new SharedHostListenerRun({} as EventHost, {} as HostListenerBinding, shared as unknown as SharedHostListener);

    run.suspend();
    run.resume();
    expect(shared.remove).not.toHaveBeenCalled();
    expect(shared.add).not.toHaveBeenCalled();

    run.index = -2;
    run.dispose();
    expect(run.index).toBe(-1);
    expect(shared.remove).not.toHaveBeenCalled();
    run.resume();
    expect(shared.add).not.toHaveBeenCalled();
  });
});
