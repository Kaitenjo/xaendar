import { expect, it } from 'vitest';
import type { ValueView } from '../../../../src/types/value-view.type';
import { readEdit, toSourceRows, toValueRows } from './value-rows';

const text = (text: string): ValueView => ({ type: 'string', text, expandable: false });

it('lists a value and its members, each one with its place, and how many are left out', () => {
  const value: ValueView = {
    type: 'object',
    text: '{ a, b }',
    expandable: true,
    entries: [{ name: 'a', value: { type: 'object', text: '{ c }', expandable: true, entries: [{ name: 'c', value: text('"c"') }] } }, { name: 'b', value: text('"b"') }],
    more: 3
  };
  const rows = toValueRows('state', value, ['0', 'state']);
  expect(rows.map(({ depth, name, path, open }) => [depth, name, path, open])).toEqual([
    [0, 'state', ['0', 'state'], true],
    [1, 'a', ['0', 'state', 'a'], true],
    [2, 'c', ['0', 'state', 'a', 'c'], false],
    [1, 'b', ['0', 'state', 'b'], false],
    [1, '…', ['0', 'state'], false]
  ]);
  expect(rows.at(-1)!.value.text).toBe('3 more');
  expect(new Set(rows.map(({ key }) => key)).size).toBe(rows.length);
});

it('lists each signal followed by the ones it reads', () => {
  const count = { name: 'count', value: text('1'), sources: [] };
  const double = { name: 'double', value: text('2'), sources: [count] };
  expect(toSourceRows([double, count]).map(({ depth, source }) => [depth, source.name])).toEqual([[0, 'double'], [1, 'count'], [0, 'count']]);
});

it('reads JSON or undefined, and nothing else', () => {
  expect(readEdit(' undefined ')).toEqual({});
  expect(readEdit('{ "a": 1 }')).toEqual({ json: '{"a":1}' });
  expect(readEdit('{ a: 1 }')).toBeUndefined();
});
