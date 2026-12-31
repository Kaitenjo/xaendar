import { describe, expect, it, vi } from 'vitest';
import type { CoreRuntime } from '../../types/runtime.type';
import { SignalNames } from './signal-names.util';

const node = {};
const names = new SignalNames({ getSignalNode: (value: unknown) => typeof value === 'object' && value && 'node' in value ? value.node : undefined } as unknown as CoreRuntime);

describe('SignalNames', () => {
  it('names the signals among the fields of an object, the first name kept', () => {
    class Cart {
      public readonly items = { node };
      public readonly total = 1;
    }

    names.addFieldsOf(undefined);
    names.addFieldsOf('text');
    expect(names.get(node)).toBeUndefined();

    names.addFieldsOf(new Cart());
    names.add('Other', [['items', { node }]]);
    expect(names.get(node)).toBe('Cart.items');
  });

  it('names the ones of an object without a class', () => {
    const own = {};
    names.addFieldsOf(Object.assign(Object.create(null) as object, { items: { node: own } }));
    expect(names.get(own)).toBe('Object.items');
  });

  it('leaves out an object refusing to be read', () => {
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();
    expect(() => names.addFieldsOf(proxy)).not.toThrow();
  });

  it('does not list the elements of an array, which may be millions', () => {
    const ownKeys = vi.fn(Reflect.ownKeys);
    const element = {};
    names.addFieldsOf(new Proxy([{ node: element }], { ownKeys }));
    names.addFieldsOf(Object.assign(new Float32Array(2), { extra: { node: element } }));
    expect(names.get(element)).toBeUndefined();
    expect(ownKeys).not.toHaveBeenCalled();
  });
});
