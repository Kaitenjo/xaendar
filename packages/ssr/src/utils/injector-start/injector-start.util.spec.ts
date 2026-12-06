import { afterEach, describe, expect, it, vi } from 'vitest';
import { disposeInjectors, startInjector } from './injector-start.util';

const CONNECTED = Symbol.for('xaendar.connected');
const DISPOSED = Symbol.for('xaendar.disposed');
const hooks = globalThis as Record<symbol, unknown>;
const installed = { connected: hooks[CONNECTED], disposed: hooks[DISPOSED] };

afterEach(() => {
  hooks[CONNECTED] = installed.connected;
  hooks[DISPOSED] = installed.disposed;
  vi.restoreAllMocks();
});

describe('startInjector', () => {
  it('starts nothing without @xaendar/di', () => {
    delete hooks[CONNECTED];

    expect(startInjector({}, fn => fn())).toBeUndefined();
  });

  it('starts the node through the function of @xaendar/di, with the runner of its initializers', () => {
    const connected = vi.fn(() => undefined);
    hooks[CONNECTED] = connected;
    const node = {};
    const run = <Result>(fn: () => Result): Result => fn();

    startInjector(node, run);

    expect(connected).toHaveBeenCalledWith(node, run);
  });
});

describe('disposeInjectors', () => {
  it('disposes of nothing without @xaendar/di', () => {
    delete hooks[DISPOSED];

    expect(() => disposeInjectors([{}], {})).not.toThrow();
  });

  it('disposes of the elements, the last first, then of the document, writing what one throws', () => {
    const order = new Array<string>();
    const first = { name: 'first' };
    const second = { name: 'second' };
    const document = { name: 'document' };
    hooks[DISPOSED] = (node: { name: string }) => {
      order.push(node.name);
      if (node === second) {
        throw new Error('dispose failed');
      }
    };
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    disposeInjectors([first, second], document);

    expect(order).toEqual(['second', 'first', 'document']);
    expect(error).toHaveBeenCalledWith(new Error('dispose failed'));
  });
});
