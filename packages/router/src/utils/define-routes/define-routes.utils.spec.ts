import { describe, expect, it } from 'vitest';
import { defineRoutes } from './define-routes.utils';

describe('defineRoutes', () => {
  it('returns the routes unchanged', () => {
    const routes = [{ path: 'a' }] as const;
    expect(defineRoutes(routes)).toBe(routes);
  });
});
