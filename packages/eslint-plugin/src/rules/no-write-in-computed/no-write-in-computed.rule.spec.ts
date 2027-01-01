import { describe, expect, it } from 'vitest';
import { lint } from '../../testing/lint.testing';

/**
 * Gives the code the rule reports.
 *
 * @param code - The code linted.
 * @returns The pieces of code, in order.
 */
const report = (code: string): readonly string[] => lint('no-write-in-computed', code).messages.map(([text]) => text);

describe('no-write-in-computed', () => {
  it.each<[code: string, reported: readonly string[]]>([
    ['computed(() => { a.set(1); return b(); });', ['a.set(1)']],
    ['writableComputed(() => { a.set(1); return b(); });', ['a.set(1)']],
    ['computed(() => untracked(() => a.update(value => value + 1)));', ['a.update(value => value + 1)']],
    ['until(() => { a.set(1); return b(); });', ['a.set(1)']],
    ['watch([b, () => { a.set(1); return 1; }], () => b.set(1));', ['a.set(1)']],
    ['resource(() => a.set(1), () => b.set(1));', ['a.set(1)']],
    ['fromAsyncIterable(() => { a.set(1); return stream(b()); });', ['a.set(1)']],
    ['httpResource(() => { a.set(1); return \'/x\'; });', ['a.set(1)']]
  ])('reports the signals written while a value is computed: %s', (code, reported) => {
    expect(report('const a = signal(1), b = signal(2), rows = [a]; async function* stream(value: number) { yield value; } ' + code)).toEqual(reported);
  });

  it.each<[code: string, reported: readonly string[]]>([
    ['effect(() => a.set(b()));', []],
    ['fromAsyncIterable(async function* () { a.set(1); yield 1; });', []],
    ['computed(() => () => a.set(1));', []],
    ['computed(() => { function write() { a.set(1); } return write; });', []],
    ['computed(() => class { public write = a.set(1); });', []],
    ['computed(() => new Map([[1, 2]]).set(1, 2));', []]
  ])('leaves out what runs later, and the effects: %s', (code, reported) => {
    expect(report('const a = signal(1), b = signal(2), rows = [a]; async function* stream(value: number) { yield value; } ' + code)).toEqual(reported);
  });
});
