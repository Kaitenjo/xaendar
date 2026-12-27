import { describe, expect, it } from 'vitest';
import { getDiskReads, startDiskReads } from './disk-reads.utils';

describe('getDiskReads()', () => {
  it('gives the steps of a request the same reads, whatever they await that needs no event', async () => {
    const reads = getDiskReads();
    await Promise.resolve();

    expect(getDiskReads()).toBe(reads);
  });

  it('gives other reads to the next event, and to a request started before it', async () => {
    const reads = getDiskReads();
    startDiskReads();
    const started = getDiskReads();
    expect(started).not.toBe(reads);

    await new Promise(resolve => setImmediate(resolve));
    expect(getDiskReads()).not.toBe(started);
  });
});
