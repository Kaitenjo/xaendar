import { describe, expect, it } from 'vitest';
import { getElementData } from './element-data.utils';

describe('getElementData', () => {
  it('reads what an extension kept on an element, by its name', () => {
    expect(getElementData<{ a: number }>({ extensions: { '@acme/fake': { a: 1 }, '@acme/other': 2 } }, '@acme/fake')).toEqual({ a: 1 });
  });

  it('gives nothing for an element holding no data, or none of the extension', () => {
    expect(getElementData({}, '@acme/fake')).toBeUndefined();
    expect(getElementData({ extensions: { '@acme/other': 2 } }, '@acme/fake')).toBeUndefined();
  });

  it('never reads what an object inherits', () => {
    expect(getElementData({ extensions: {} }, 'toString')).toBeUndefined();
    expect(getElementData({ extensions: {} }, '__proto__')).toBeUndefined();
  });
});
