import { describe, expect, it, vi } from 'vitest';
import type { ServerOutput } from '../../types/server-output.type';
import { flatten, settle } from './flatten.util';

/**
 * Creates a part rendered after a turn of the event loop.
 */
const later = (output: ServerOutput): Promise<ServerOutput> => new Promise(resolve => setTimeout(() => resolve(output)));

describe('settle', () => {
  it('waits for every part, the ones of their output included', async () => {
    const inner = vi.fn();
    const deepest = later(['c']).then(output => {
      inner();
      return output;
    });

    await settle(['a', later(['b', deepest]), Promise.resolve([])]);

    expect(inner).toHaveBeenCalledOnce();
  });

  it('waits for a part once, however many times its output is waited for', async () => {
    const part = later(['b']);
    const then = vi.spyOn(part, 'then');

    await Promise.all([settle([part]), settle(['a', part])]);
    await settle([part]);

    expect(then).toHaveBeenCalledOnce();
  });

  it('is rejected as soon as a part is, whoever waits for it, leaving no rejection unhandled', async () => {
    const failing = later([]).then((): ServerOutput => [Promise.reject(new Error('no data'))]);
    const pending = new Promise<ServerOutput>(() => undefined);

    await expect(settle([pending, failing])).rejects.toThrow('no data');
    await expect(flatten([failing])).rejects.toThrow('no data');
  });
});

describe('flatten', () => {
  it('joins the texts in their order, a part in its place whenever it was rendered', async () => {
    expect(await flatten(['a', later(['b', Promise.resolve(['c']), 'd']), Promise.resolve([]), 'e', Promise.resolve(['f'])])).toBe('abcdef');
    expect(await flatten([])).toBe('');
  });

  it('joins the texts of an output without parts rendered later as they are, keeping none of them apart', async () => {
    const output: ServerOutput = ['a', 'b', 'c'];
    const values = vi.spyOn(output, 'values');

    expect(await flatten(output)).toBe('abc');
    expect(values).not.toHaveBeenCalled();
  });

  it('joins thousands of parts nested in one another, each level waiting for its content, in a time growing with them alone', async () => {
    const LEVELS = 3000;
    const nest = (level: number): ServerOutput => {
      if (level === LEVELS) {
        return [];
      }

      const content = [`<${level}>`, Promise.resolve().then(() => nest(level + 1))];
      // As the `<style>` of a shadow root, written once its content is rendered
      return [settle(content).then(() => ['s']), ...content];
    };

    const start = process.cpuUsage();
    const html = await flatten(nest(0));
    const { user } = process.cpuUsage(start);

    expect(html).toBe(Array.from({ length: LEVELS }, (_, level) => `s<${level}>`).join(''));
    // Some tens of milliseconds, against tens of seconds when each level waits again for the ones below it
    expect(user / 1000).toBeLessThan(3000);
  });
});
