import { expect, it } from 'vitest';
import { formatDuration, formatTime, toBar } from './format';

it('writes a duration precise enough to compare the short ones', () => {
  expect([0, .1, 9.876, 12.34].map(formatDuration)).toEqual(['<0.1 ms', '0.10 ms', '9.88 ms', '12.3 ms']);
});

it('writes a time in seconds', () => {
  expect(formatTime(1234)).toBe('1.23 s');
});

it('measures a duration on the longest one, never without a bar', () => {
  expect([toBar(5, 10), toBar(10, 10), toBar(.01, 10), toBar(0, 0)]).toEqual([50, 100, 1, 1]);
});
