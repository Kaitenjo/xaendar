import { describe, expect, it } from 'vitest';
import { runInOrder } from './run-in-order.ts';

/**
 * Runs tasks that end one at a time, in the order they started, and writes down each start and end.
 *
 * @param dependencies - The name of each task with the ones it waits for.
 * @param limit - How many tasks run at the same time.
 * @param failing - The tasks that fail.
 * @returns What happened, as `+core` for a start and `-core` for an end, and the tasks never started.
 */
async function runRecorded(dependencies: Record<string, string[]>, limit = 4, failing: string[] = []): Promise<{ events: string, unstarted: Record<string, string[]> }> {
  const events: string[] = [];
  let last = Promise.resolve();
  const unstarted = await runInOrder(new Map(Object.entries(dependencies)), limit, async name => {
    events.push(`+${name}`);
    // Ends in a turn of its own, once the one started before it has: the tasks it frees start first
    last = last.then(() => new Promise(resolve => setImmediate(resolve)));
    await last;
    events.push(`-${name}`);
    return !failing.includes(name);
  });
  return { events: events.join(' '), unstarted: Object.fromEntries(unstarted) };
}

describe('run in order', () => {
  it('starts each task once all the ones it waits for succeeded', async () => {
    const { events, unstarted } = await runRecorded({ core: ['signals', 'types'], signals: ['types'], types: [], cli: ['core', 'types'] });
    expect(events).toBe('+types -types +signals -signals +core -core +cli -cli');
    expect(unstarted).toEqual({});
  });

  it('runs at the same time the tasks waiting for no other, as many as the limit', async () => {
    const free = { a: [], b: [], c: [] };
    expect((await runRecorded(free)).events).toBe('+a +b +c -a -b -c');
    expect((await runRecorded(free, 2)).events).toBe('+a +b -a +c -b -c');
    expect((await runRecorded(free, 1)).events).toBe('+a -a +b -b +c -c');
  });

  it('starts none of the tasks waiting for one that failed, however far, and goes on with the others', async () => {
    const { events, unstarted } = await runRecorded({ core: ['types'], forms: ['core', 'internals'], internals: [], types: [], ui: ['internals'] }, 4, ['types']);
    expect(events).toBe('+internals +types -internals +ui -types -ui');
    expect(unstarted).toEqual({ core: ['types'], forms: ['core'] });
  });

  it('starts neither the tasks of a cycle nor one waiting for a name that is no task', async () => {
    const { events, unstarted } = await runRecorded({ a: ['b'], b: ['a'], c: [], d: ['c', 'renamed'] });
    expect(events).toBe('+c -c');
    expect(unstarted).toEqual({ a: ['b'], b: ['a'], d: ['renamed'] });
  });

  it('leaves the map it reads as it was, and ends at once with no task', async () => {
    const dependencies = new Map([['core', ['types']], ['types', []]]);
    await runInOrder(dependencies, 4, async () => true);
    expect(dependencies).toEqual(new Map([['core', ['types']], ['types', []]]));
    await expect(runInOrder(new Map(), 4, async () => true)).resolves.toEqual(new Map());
  });
});
