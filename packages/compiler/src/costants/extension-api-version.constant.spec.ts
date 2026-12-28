import { describe, expect, it } from 'vitest';
import { defineExtension } from '../extension/utils/define-extension/define-extension.utils';
import { EXTENSION_API_VERSION } from './extension-api-version.constant';

describe('EXTENSION_API_VERSION', () => {
  it('is the version of the API the compiler provides, the only one it accepts', () => {
    expect(EXTENSION_API_VERSION).toBe(1);
    expect(() => defineExtension({ name: 'a', apiVersion: EXTENSION_API_VERSION })).not.toThrow();
    expect(() => defineExtension({ name: 'a', apiVersion: EXTENSION_API_VERSION + 1 })).toThrow();
  });
});
