import { describe, expect, it } from 'vitest';
import type { ServerOutput } from '../../types/server-output.type';
import { abandonOutput } from './abandon-output.util';

describe('abandonOutput', () => {
  it('handles the failure of the parts of an output, and of the parts of their own output, rendered later', async () => {
    const inner = Promise.withResolvers<ServerOutput>();
    const failing = Promise.withResolvers<ServerOutput>();
    const resolved = Promise.resolve<ServerOutput>(['<i>', inner.promise]);

    abandonOutput(['<p>', resolved, failing.promise]);
    failing.reject(new Error('part'));
    await resolved;
    inner.reject(new Error('inner part'));

    // An unhandled rejection would fail the spec
    await expect(new Promise(resolve => setTimeout(resolve, 0))).resolves.toBeUndefined();
  });
});
