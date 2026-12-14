import { describe, expect, it, vi } from 'vitest';
import { throwDestroyedOwner } from './destroyed-owner.util';

// `DEV_MODE` read through a getter, so that a spec checks the short message of a build for production
const devMode = vi.hoisted(() => ({ value: true }));
vi.mock('../dev-mode/dev-mode.util', async importOriginal => ({ ...await importOriginal<object>(), get DEV_MODE() {
  return devMode.value;
} }));

describe('throwDestroyedOwner()', () => {
  it('explains in development, and throws a short message in a build for production', () => {
    expect(() => throwDestroyedOwner()).toThrow('Cannot create a component from a component or a directive already destroyed');
    devMode.value = false;
    try {
      expect(() => throwDestroyedOwner()).toThrow(new Error('createComponent: owner destroyed'));
    } finally {
      devMode.value = true;
    }
  });
});
