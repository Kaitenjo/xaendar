import { beforeEach, describe, expect, it } from 'vitest';
import { GLOBAL_STATE } from './globals';

describe('globals', () => {

  beforeEach(() => {
    GLOBAL_STATE.computing = null;
    GLOBAL_STATE.frozen = false;
  });

  describe('GLOBAL_STATE initial state', () => {
    it('should have computing set to null', () => {
      expect(GLOBAL_STATE.computing).toBeNull();
    });

    it('should have frozen set to false', () => {
      expect(GLOBAL_STATE.frozen).toBe(false);
    });
  });
});
