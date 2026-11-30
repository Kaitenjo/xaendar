import { describe, expect, it } from 'vitest';
import type { Span } from '../../../types/span.type';
import { readCaseValues } from './case-values.utils';

describe('readCaseValues()', () => {
  it('reads each value separated by a comma outside of the groups and of the literals, with its span', () => {
    const values = new Array<string>();
    const spans = new Array<Span>();

    readCaseValues('\'a, b\', f(1, 2), Status.Done', { start: 10, end: 39 }, values, spans);

    expect(values).toEqual(['\'a, b\'', 'f(1, 2)', 'Status.Done']);
    expect(spans).toEqual([{ start: 10, end: 16 }, { start: 18, end: 25 }, { start: 27, end: 38 }]);
  });

  it('throws for a value that is not a valid expression, pointing to it', () => {
    expect(() => readCaseValues('1, b = 2', { start: 10, end: 18 }, [], [])).toThrow(expect.objectContaining({ cause: { start: 15, end: 16 } }));
  });
});
