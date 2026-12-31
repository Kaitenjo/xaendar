import { expect, it } from 'vitest';
import type { TreeNode } from '../../../../src/types/tree-node.type';
import { findHolders, moveInTree, toTreeRows } from './tree-rows';

const create = (id: number, depth: number, name: string, directives: string[] = []): TreeNode => ({ id, depth, name, kind: 'component', directives });

const NODES = [create(1, 0, 'x-app'), create(2, 1, 'x-list'), create(3, 2, 'x-row', ['Draggable']), create(4, 2, 'x-row'), create(5, 1, 'x-footer')];
const NONE: ReadonlySet<number> = new Set();
const ids = (closed: ReadonlySet<number>, search = ''): number[] => toTreeRows(NODES, closed, search).map(({ node }) => node.id);

it('lists the elements but the ones a closed one holds', () => {
  expect(ids(NONE)).toEqual([1, 2, 3, 4, 5]);
  expect(ids(new Set([2]))).toEqual([1, 2, 5]);
  expect(ids(new Set([1, 2]))).toEqual([1]);
  expect(toTreeRows(NODES, new Set([2]), '').map(({ parent, open }) => [parent, open])).toEqual([[true, true], [true, false], [false, false]]);
});

it('lists the elements found by their name or by a directive, inside the ones holding them, closed or not', () => {
  expect(ids(new Set([1]), ' DRAG ')).toEqual([1, 2, 3]);
  expect(ids(NONE, 'footer')).toEqual([1, 5]);
  expect(ids(NONE, 'nothing')).toEqual([]);
});

it('counts the rows of the elements held by the same one, among the ones shown', () => {
  const places = (closed: ReadonlySet<number>, search = '') => toTreeRows(NODES, closed, search).map(({ position, siblings }) => [position, siblings.count]);
  expect(places(NONE)).toEqual([[1, 1], [1, 2], [1, 2], [2, 2], [2, 2]]);
  expect(places(new Set([2]))).toEqual([[1, 1], [1, 2], [2, 2]]);
  expect(places(NONE, 'draggable')).toEqual([[1, 1], [1, 1], [1, 1]]);
  expect(toTreeRows([create(1, 0, 'x-a'), create(2, 1, 'x-b'), create(3, 0, 'x-c'), create(4, 1, 'x-d')], NONE, '').map(({ position, siblings }) => [position, siblings.count])).toEqual([[1, 2], [1, 1], [2, 2], [1, 1]]);
});

it('finds the elements holding another one', () => {
  const nodes = [create(1, 0, 'x-a'), create(2, 1, 'x-b'), create(3, 2, 'x-c'), create(4, 1, 'x-d'), create(5, 2, 'x-e')];
  expect([3, 5, 4, 1, 9, undefined].map(id => findHolders(nodes, id))).toEqual([[1, 2], [1, 4], [1], [], [], []]);
});

it('moves among the rows with the keys of a tree', () => {
  const rows = toTreeRows(NODES, new Set([2]), '');
  const move = (selected: number | undefined, key: string) => moveInTree(rows, selected, key);
  expect(move(1, 'ArrowDown')).toEqual({ select: 2 });
  expect(move(5, 'ArrowDown')).toBeUndefined();
  expect(move(undefined, 'ArrowDown')).toEqual({ select: 1 });
  expect(move(2, 'ArrowUp')).toEqual({ select: 1 });
  expect(move(undefined, 'ArrowUp')).toEqual({ select: 5 });
  expect(move(5, 'Home')).toEqual({ select: 1 });
  expect(move(1, 'End')).toEqual({ select: 5 });
  expect(move(2, 'ArrowRight')).toEqual({ toggle: 2 });
  expect(move(1, 'ArrowRight')).toEqual({ select: 2 });
  expect(move(5, 'ArrowRight')).toBeUndefined();
  expect(move(1, 'ArrowLeft')).toEqual({ toggle: 1 });
  expect(move(5, 'ArrowLeft')).toEqual({ select: 1 });
  expect(move(undefined, 'ArrowLeft')).toBeUndefined();
  expect(move(1, 'a')).toBeUndefined();
});
