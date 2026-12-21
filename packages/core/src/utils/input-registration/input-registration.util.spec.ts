import { describe, expect, it, vi } from 'vitest';
import { INTERNAL_ALIAS_TO_ATTRIBUTE, INTERNAL_REQUIRED_INPUTS } from '../../costants';
import type { WebComponentMetadata } from '../../types/web-component/web-component-metadata.type';
import { inputOfAccessor, registerInput } from './input-registration.util';

// `DEV_MODE` read through a getter, so that a spec checks the short message of a build for production
const devMode = vi.hoisted(() => ({ value: true }));
vi.mock('../dev-mode/dev-mode.util', async importOriginal => ({ ...await importOriginal<object>(), get DEV_MODE() {
  return devMode.value;
} }));


describe('registerInput()', () => {
  it('registers the name an input is bound with, its alias or the name of its property', () => {
    const metadata: Partial<WebComponentMetadata> = {};
    registerInput(metadata, 'value', undefined, false, 'undefined', false);
    registerInput(metadata, 'checked', 'on', false, 'undefined', false);

    expect(metadata[INTERNAL_ALIAS_TO_ATTRIBUTE]).toEqual({ value: 'value', on: 'checked' });
    expect(metadata[INTERNAL_REQUIRED_INPUTS]).toBeUndefined();
  });

  it('registers a required input, and removes it when a subclass declares it again optional', () => {
    const parent: Partial<WebComponentMetadata> = {};
    registerInput(parent, 'value', undefined, true, 'undefined', false);
    const child: Partial<WebComponentMetadata> = Object.create(parent);
    registerInput(child, 'value', undefined, false, 'undefined', false);

    expect(parent[INTERNAL_REQUIRED_INPUTS]).toEqual(new Set(['value']));
    expect(child[INTERNAL_REQUIRED_INPUTS]).toEqual(new Set());
  });

  it('keeps the inputs of a subclass out of the metadata of its parent', () => {
    const parent: Partial<WebComponentMetadata> = {};
    registerInput(parent, 'value', undefined, false, 'undefined', false);
    const child: Partial<WebComponentMetadata> = Object.create(parent);
    registerInput(child, 'label', undefined, true, 'undefined', false);

    expect(parent[INTERNAL_ALIAS_TO_ATTRIBUTE]).toEqual({ value: 'value' });
    expect(parent[INTERNAL_REQUIRED_INPUTS]).toBeUndefined();
    expect(child[INTERNAL_ALIAS_TO_ATTRIBUTE]).toEqual({ value: 'value', label: 'label' });
  });
});

describe('inputOfAccessor()', () => {
  it('throws a short message for an accessor declaring no input in a build for production', () => {
    devMode.value = false;
    try {
      expect(() => inputOfAccessor({ metadata: {}, name: 'size' } as unknown as Parameters<typeof inputOfAccessor>[0], 'Attribute')).toThrow(new Error('@Attribute: no input'));
    } finally {
      devMode.value = true;
    }
  });
});
