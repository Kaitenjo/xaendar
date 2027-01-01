// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProfileView, UpdateView } from '../../types/update-view.type';
import { Recorder } from './recorder.model';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const core = await import('@xaendar/core/devtools');
const { effect, resource, signal, writableComputed } = await import('@xaendar/reactivity');
const updates = new Array<UpdateView>();
let profile: readonly ProfileView[];
const recorder = new Recorder(core, () => 'count', (update, costs) => {
  updates.push(update);
  profile = costs;
});
const { set } = Signal.State.prototype;
const flush = () => new Promise<void>(resolve => setTimeout(resolve, 1));
const about = (owner: string, label = '') => () => ({ owner, label });

afterEach(() => {
  recorder.stop();
  Signal.State.prototype.set = set;
  updates.length = 0;
});

describe('Recorder', () => {
  it('records nothing until it starts, and gives the signals back once it stops', async () => {
    const count = new Signal.State(0);
    count.set(1);
    recorder.stop();
    recorder.start();
    recorder.start();
    expect(recorder.active).toBe(true);
    expect(Signal.State.prototype.set).not.toBe(set);
    count.set(2);
    recorder.stop();
    expect(recorder.active).toBe(false);
    expect(Signal.State.prototype.set).toBe(set);
    await flush();
    expect(updates).toEqual([]);
  });

  it('records the writes changing a signal, a limited number', async () => {
    const count = new Signal.State<unknown>(0);
    recorder.start();
    count.set(0);
    count.set(1);
    count.set('a');
    await flush();
    expect(updates).toMatchObject([{ id: 1, duration: 0, causes: [{ name: 'count', previous: '0', next: '1' }, { name: 'count', previous: '1', next: '"a"' }], work: [], more: 0 }]);

    for (let i = 0; i < 100; i++) {
      count.set(i);
    }

    await flush();
    expect(updates[1].causes).toHaveLength(50);
  });

  it('records the writes changing a signal without changing its value, and what the signals keeping it elsewhere hold', async () => {
    const list = signal(['a'], { equals: () => false });
    const never = signal(1, { equals: () => true });
    const double = writableComputed(() => 2);
    const loaded = resource(() => 1, async () => 'ok', { owner: null });
    await vi.waitFor(() => expect(loaded.status()).toBe('resolved'));
    recorder.start();
    list.set(list());
    never.set(2);
    double.set(50);
    loaded.reload();
    await vi.waitFor(() => expect(updates.flatMap(({ causes }) => causes)).toEqual([
      { name: 'count', previous: 'Array(1)', next: 'Array(1)' },
      { name: 'count', next: '50' },
      { name: 'count', next: '{ status: "reloading", value: "ok" }' },
      { name: 'count', next: '{ status: "resolved", value: "ok" }' }
    ]));
  });

  it('leaves out the writes giving a writable computed signal the value it holds, for its own `equals`', async () => {
    const double = writableComputed(() => 2);
    const user = writableComputed(() => ({ id: 1 }), { equals: (previous, next) => previous.id === next.id });
    const always = writableComputed(() => 1, { equals: () => false });
    double();
    recorder.start();
    double.set(2);
    user.set({ id: 2 });
    user.set({ id: 2 });
    await flush();
    double.set(3);
    double.set(3);
    double.set(2);
    always.set(1);
    await flush();
    double.set(2);
    await flush();
    expect(updates.map(({ causes }) => causes.map(({ next }) => next))).toEqual([['{ id: 2 }'], ['3', '2', '1']]);
  });

  it('makes the effect writing a writable computed signal depend on nothing its `equals` reads', async () => {
    const tolerance = signal(0);
    const price = writableComputed(() => 0, { equals: (previous, next) => Math.abs(next - previous) <= tolerance() });
    recorder.start();
    const write = vi.fn(() => price.set(5));
    const writer = effect(write);
    await flush();
    tolerance.set(1);
    await flush();
    expect(write).toHaveBeenCalledOnce();
    expect(updates[0].causes).toEqual([{ name: 'count', next: '5' }]);
    writer();
  });

  it('lets the application write a value that refuses to be read', async () => {
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();
    const held = new Signal.State<unknown>(0);
    recorder.start();
    held.set(proxy);
    held.set(Object.create(Object.create(null) as object));
    await flush();
    expect(updates[0].causes).toEqual([{ name: 'count', previous: '0', next: '(unreadable)' }, { name: 'count', previous: '(unreadable)', next: '{}' }]);
  });

  it('times the runs, the ones each holds apart, and sums what each component cost', async () => {
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    recorder.start();
    recorder.time('render', about('<x-a>'), () => {
      now += 5;
      recorder.time('render', about('<x-b>'), () => now += 3);
      recorder.time('render', about('<x-waiting>'), () => undefined, () => false);
    }, () => true);
    recorder.time('effect', about('<x-b>', 'text'), () => now += 1);
    expect(() => recorder.time('effect', about('<x-b>', 'title'), () => {
      now += 1;
      throw new Error('no');
    })).toThrow('no');
    await flush();
    vi.restoreAllMocks();

    expect(updates).toEqual([{
      id: 1, at: 0, duration: 10, causes: [], more: 0,
      work: [
        { kind: 'render', owner: '<x-a>', label: '', depth: 0, total: 8, self: 5 },
        { kind: 'render', owner: '<x-b>', label: '', depth: 1, total: 3, self: 3 },
        { kind: 'effect', owner: '<x-b>', label: 'text', depth: 0, total: 1, self: 1 },
        { kind: 'effect', owner: '<x-b>', label: 'title', depth: 0, total: 1, self: 1 }
      ]
    }]);
    expect(profile).toEqual([{ owner: '<x-a>', renders: 1, runs: 0, time: 5 }, { owner: '<x-b>', renders: 1, runs: 2, time: 5 }]);
  });

  it('sends a part of the runs of a long update, counting them all', async () => {
    recorder.start();
    for (let i = 0; i < 250; i++) {
      recorder.time('effect', about('<x-a>'), () => undefined);
    }

    await flush();
    expect([updates[0].work.length, updates[0].more, profile[0].runs]).toEqual([200, 50, 250]);
  });

  it('leaves the signals to what wrapped them after it, passing the writes on', () => {
    const count = new Signal.State(0);
    recorder.start();
    const wrapped = Signal.State.prototype.set;
    const other = function(this: Signal.State, value: unknown): void {
      wrapped.call(this, value);
    };
    Signal.State.prototype.set = other;
    recorder.stop();
    expect(Signal.State.prototype.set).toBe(other);
    count.set(4);
    expect(count.get()).toBe(4);
  });
});
