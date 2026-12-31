import { loadSignals } from '@xaendar/signals';
import { describe, expect, it, vi } from 'vitest';
import { CLEANUP, HEADER } from '../../costants';
import type { _Context } from '../../types/context.type';
import type { _ScopeLayout } from '../../types/scope-layout.type';
import { _scope, clear, EMPTY_LAYOUT, refresh, update } from '../../utils/context/context.util';
import { _bindEffect } from './binding';

/**
 * The layout of a scope declaring `row`.
 */
const ROW_LAYOUT: _ScopeLayout = { size: HEADER + 1, nodes: HEADER + 1, variables: ['row'] };

loadSignals();

/**
 * Helper: flushes the microtask queue so that scheduled effect
 * re-runs are executed synchronously within the test.
 */
const flushMicrotasks = () => new Promise<void>(resolve => queueMicrotask(resolve));

describe('_bindEffect', () => {
  it('keeps nothing for a binding reading neither a signal nor a variable of the template', () => {
    const context = _scope(null, EMPTY_LAYOUT);
    const callback = vi.fn();
    _bindEffect(context, callback, 'value');

    expect(callback).toHaveBeenCalledExactlyOnceWith('value', undefined, undefined);
    expect(context[CLEANUP]).toBeNull();
  });

  it('registers in the context a binding reading variables of the template, without an effect when it reads no signal', () => {
    const context = _scope(null, ROW_LAYOUT);
    context[HEADER] = 'a';
    const seen = new Array<unknown>();
    const callback = (scope: _Context) => { seen.push(scope[HEADER]); };
    _bindEffect(context, callback, context, undefined, undefined, [0]);

    update(context, HEADER, 'b');
    refresh(context, [0]);

    expect(seen).toEqual(['a', 'b']);
    expect(context[CLEANUP]).toMatchObject({ reads: [0], effect: expect.any(Number) });
  });

  it('makes a binding reading a variable and a signal an effect too, running again for both, disposed with the context', async () => {
    const context = _scope(null, ROW_LAYOUT);
    context[HEADER] = 'a';
    const state = new Signal.State(1);
    const seen = new Array<string>();
    _bindEffect(context, (scope: _Context, source: Signal.State<number>) => { seen.push(`${String(scope[HEADER])}${source.get()}`); }, context, state, undefined, [0]);

    state.set(2);
    await flushMicrotasks();
    update(context, HEADER, 'b');
    refresh(context, [0]);
    clear(context);
    state.set(3);
    await flushMicrotasks();

    expect(seen).toEqual(['a1', 'a2', 'b2']);
    expect(Signal.subtle.hasSinks(state)).toBe(false);
  });

  it('runs the callback with its arguments, again when a signal it read changes, and is disposed with the context', async () => {
    const context = _scope(null, EMPTY_LAYOUT);
    const state = new Signal.State(1);
    const seen: Array<[string, number]> = [];
    _bindEffect(context, (label: string, source: Signal.State<number>) => { seen.push([label, source.get()]); }, 'value', state);

    state.set(2);
    await flushMicrotasks();
    clear(context);
    state.set(3);
    await flushMicrotasks();

    expect(seen).toEqual([['value', 1], ['value', 2]]);
    expect(Signal.subtle.hasSinks(state)).toBe(false);
  });
});
