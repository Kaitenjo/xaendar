import { describe, expect, it } from 'vitest';
import { fakeExtension } from '../../../testing/fake-extension/fake-extension.constant';
import { ExtensionRegistry } from '../../registry/extension-registry.model';
import { createRegistry } from './create-registry.utils';

describe('createRegistry', () => {
  it('builds the registry of the extensions', () => {
    const registry = createRegistry([fakeExtension]);

    expect(registry).toBeInstanceOf(ExtensionRegistry);
    expect(registry.extensions).toEqual([fakeExtension]);
  });

  it('builds the empty registry without extensions', () => {
    expect(createRegistry().isEmpty).toBe(true);
    expect(createRegistry([]).key).toBe('');
  });

  it('throws on an extension that is not valid', () => {
    expect(() => createRegistry([{ name: 'a', apiVersion: 9 }])).toThrow('Extension "a" is written for the API 9 of the compiler');
  });
});
