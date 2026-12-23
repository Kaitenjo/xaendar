import { describe, expect, it } from 'vitest';
import { assertSignalExports } from './signal-exports.utils';

describe('assertSignalExports', () => {
  it.each([
    [{ functions: ['store'] }],
    [{ types: ['Store'] }],
    [{ functions: ['store', '$store'], types: ['Store'] }]
  ])('accepts %o', value => {
    expect(() => assertSignalExports(value, 'The signals')).not.toThrow();
  });

  it.each([
    ['not an object', 'store', 'The signals of x are not an object: write the names the module exports, e.g. { "functions": ["store"], "types": ["Store"] }'],
    ['null', null, 'are not an object'],
    ['a list', ['store'], 'are not an object'],
    ['a name out of a list', { functions: 'store' }, 'have "functions" that is not a list of names'],
    ['null in place of a list', { types: null }, 'have "types" that is not a list of names'],
    ['what is no name', { types: [1] }, 'have "types" that is not a list of names'],
    ['a name no module exports', { functions: ['my-store'] }, 'have "functions" that is not a list of names'],
    ['nothing', {}, 'name nothing'],
    ['empty lists', { functions: [], types: [] }, 'name nothing']
  ])('rejects %s', (_description, value, message) => {
    expect(() => assertSignalExports(value, 'The signals of x')).toThrow(message);
  });
});
