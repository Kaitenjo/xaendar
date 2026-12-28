import { describe, expect, it } from 'vitest';
import type { MessageShape } from '../../types/message-shape.type';
import { parseMessage } from '../message-parser/message-parser.utils';
import { mergeMessageShapes } from './message-shape.utils';

/**
 * Writes a shape as plain objects.
 */
const plain = ({ names, elements }: MessageShape): unknown => [[...names], Object.fromEntries([...elements].map(([name, shape]) => [name, plain(shape)]))];
const shapeOf = (...messages: readonly string[]) => plain(mergeMessageShapes(messages.map(message => parseMessage(message))));

describe('mergeMessageShapes', () => {
  it('holds the interpolations and the elements of a message, each element with its own', () => {
    expect(shapeOf('a')).toEqual([[], {}]);
    expect(shapeOf('{a} <1>{b} <2/> {b}</1> {c}')).toEqual([['a', 'c'], { 1: [['b'], { 2: [[], {}] }] }]);
  });

  it('holds the ones of every language, where each writes them', () => {
    expect(shapeOf('<1>x</1> <2>y</2> {a}', '<2>y <1>x {a}</1></2>')).toEqual([['a'], { 1: [[], {}], 2: [[], { 1: [['a'], {}] }] }]);
  });

  it('holds the ones of every branch of a plural, but not the name it selects on', () => {
    expect(shapeOf('{n, plural, one {<1>x</1>} other {{a} <2>{n}</2>}}', '{n, plural, few {<1>{n}</1>} other {{a}}}')).toEqual([['a'], { 1: [['n'], {}], 2: [['n'], {}] }]);
  });
});
