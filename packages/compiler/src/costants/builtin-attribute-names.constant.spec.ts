import { describe, expect, it } from 'vitest';
import { createRegistry } from '../extension/utils/create-registry/create-registry.utils';
import { BUILTIN_ATTRIBUTE_NAMES } from './builtin-attribute-names.constant';

describe('BUILTIN_ATTRIBUTE_NAMES', () => {
  it('lists each name once', () => {
    expect(new Set(BUILTIN_ATTRIBUTE_NAMES).size).toBe(BUILTIN_ATTRIBUTE_NAMES.length);
  });

  it.each(BUILTIN_ATTRIBUTE_NAMES)('keeps the name %s from the extensions', name => {
    expect(() => createRegistry([{ name: 'a', apiVersion: 1, element: { names: [name] } }])).toThrow(`reserves the attribute "${name}", which the compiler uses already`);
  });
});
