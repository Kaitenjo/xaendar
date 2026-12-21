import { describe, expect, it } from 'vitest';
import { EMPTY_REGISTRY } from './empty-registry.constant';

describe('EMPTY_REGISTRY', () => {
  it('holds no extension', () => {
    expect(EMPTY_REGISTRY.isEmpty).toBe(true);
    expect(EMPTY_REGISTRY.key).toBe('');
  });
});
