// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { _observeRows, _rowsObserver } from './rows-observer.util';

describe('_observeRows', () => {
  it('registers the observer of the rows of a node, replaced by the next one and forgotten without one', () => {
    const list = document.createElement('ul');
    const first = { rowsChange: vi.fn() };
    const second = { rowsChange: vi.fn() };
    expect(_rowsObserver(list)).toBeUndefined();

    _observeRows(list, first);
    expect(_rowsObserver(list)).toBe(first);

    _observeRows(list, second);
    expect(_rowsObserver(list)).toBe(second);

    _observeRows(list, undefined);
    expect(_rowsObserver(list)).toBeUndefined();
  });
});
