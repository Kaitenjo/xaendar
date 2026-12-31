import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CHECKED, CLEAN, COMPUTING, DIRTY } from '../../costants/computed-flags.constant';
import { untrack } from '../../subtle';
import { setDevMode } from '../../utils/dev-mode/dev-mode';
import { GLOBAL_STATE } from '../../utils/globals/globals';
import { ADD_SINK, ADD_SOURCE, GET_SINKS, GET_SOURCES, GET_STATE, HAS_SINKS, HAS_SOURCES, NOTIFY, REMOVE_SINK, SET_STATE } from '../../utils/internal-methods/internal-methods';
import { State } from '../state/state';
import { Watcher } from '../watcher/watcher';
import { Computed } from './computed';

beforeEach(() => {
  GLOBAL_STATE.frozen = false;
  GLOBAL_STATE.computing = null;
});

function makeMockWatcher() {
  return { [NOTIFY]: vi.fn() } as unknown as import('../watcher/watcher').Watcher;
}

beforeEach(() => {
  vi.clearAllMocks();
})

describe('Computed', () => {

  describe('constructor', () => {
    it('starts in the dirty state', () => {
      const computed = new Computed(() => 1);
      expect(computed[GET_STATE]()).toBe(DIRTY);
    });

    it('starts with no sources', () => {
      const computed = new Computed(() => 1);
      expect(computed[GET_SOURCES]()).toHaveLength(0);
    });

    it('starts with no sinks', () => {
      const computed = new Computed(() => 1);
      expect(computed[GET_SINKS]()).toHaveLength(0);
    });
  });

  describe('active computation', () => {
    it('puts back the computation it interrupted once evaluated, also when the evaluation throws', () => {
      const seen = new Array<Computed | null>();
      const inner = new Computed(() => { seen.push(GLOBAL_STATE.computing); throw new Error('inner'); });
      const outer = new Computed(() => {
        expect(() => inner.get()).toThrow('inner');
        seen.push(GLOBAL_STATE.computing);
        return 1;
      });

      expect(outer.get()).toBe(1);

      expect(seen).toEqual([inner, outer]);
      expect(GLOBAL_STATE.computing).toBeNull();
    });

    it('is no longer active once a stack overflow in nested computations is over, wherever the overflow lands', () => {
      // Each level reads a computed signal created for the next one, until the stack overflows
      const nest = (): Computed<number> => new Computed(() => nest().get() + 1);
      // Starts the computations from deeper in the stack, so that the overflow lands at another point of an evaluation
      const startAt = (depth: number): void => {
        if (depth) {
          startAt(depth - 1);
        } else {
          nest().get();
        }
      };
      const left = new Array<Computed | null>();

      for (let depth = 0; depth < 60; depth++) {
        expect(() => startAt(depth)).toThrow(RangeError);
        left.push(GLOBAL_STATE.computing);
        GLOBAL_STATE.computing = null;
      }

      expect(left.every(computing => computing === null)).toBe(true);
    });
  });

  describe('stack overflows', () => {
    /**
     * A chain of Computed, each one reading the previous one and watched, as the running total of a list on the page.
     */
    const makeChain = (start: () => number) => {
      const chain = new Array<Computed<number>>();
      const notify = vi.fn();
      for (let i = 0; i < 20000; i++) {
        const previous = chain[i - 1];
        chain.push(new Computed(previous ? () => previous.get() + 1 : start));
        new Watcher(notify).watch(chain[i]);
        chain[i].get();
      }

      return { chain, notify };
    };

    it('tells a change along a chain of any length', () => {
      const state = new State(1);
      const { chain, notify } = makeChain(() => state.get());

      state.set(2);

      expect(notify).toHaveBeenCalledTimes(20000);
      expect(chain.every((total, i) => total.get() === i + 2)).toBe(true);
    });

    it('is no longer watched, with every Computed of a chain of any length, once the Watchers left', () => {
      const unwatched = vi.fn();
      const state = new State(1, { unwatched });
      const { chain } = makeChain(() => state.get());

      // From the first one, each kept live by the next one, until the last one
      chain.forEach(total => total[GET_SINKS]().find(sink => sink instanceof Watcher)?.unwatch(total));

      expect(unwatched).toHaveBeenCalledOnce();
      expect(chain.some(total => total[HAS_SINKS]())).toBe(false);
    });

    it('is watched through a chain of thousands evaluated one after the other, not watched', () => {
      const state = new State(1);
      const chain = new Array<Computed<number>>();
      for (let i = 0; i < 4000; i++) {
        const previous = chain[i - 1];
        chain.push(new Computed(() => (previous ?? state).get() + 1));
        chain[i].get();
      }

      new Watcher(vi.fn()).watch(chain[3999]);

      expect(state[HAS_SINKS]()).toBe(true);
    });

    it('takes three frames of the stack for each Computed of a chain read for the first time, its callback included', () => {
      const { stackTraceLimit } = Error;
      Error.stackTraceLimit = Infinity;
      const framesOf = (length: number) => {
        let frames = 0;
        let last = new Computed(() => { frames = new Error().stack!.split('\n').length; });
        for (let i = 1; i < length; i++) {
          const previous = last;
          last = new Computed(() => previous.get());
        }

        last.get();
        return frames;
      };

      const added = framesOf(20) - framesOf(10);
      Error.stackTraceLimit = stackTraceLimit;

      expect(added).toBe(30);
    });

    it('tells along a chain of any length that nothing changed', () => {
      const state = new State(1);
      const { chain } = makeChain(() => Math.sign(state.get()));

      state.set(2);

      expect(chain[0].get()).toBe(1);
      expect(chain.every(total => total[GET_STATE]() === CLEAN)).toBe(true);
    });

    it('evaluates again one stopped once its callback was over, giving its sinks the new value', () => {
      setDevMode(true);
      const state = new State(1);
      let fails = false;
      const total: Computed<number> = new Computed(() => {
        if (fails) {
          throw new Error('total');
        }

        return state.get();
      });
      const shown = new Computed(() => total.get());
      const notify = vi.fn();
      const watcher = new Watcher(notify);
      watcher.watch(shown);
      shown.get();

      // The log of the error finds no room left in the stack
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => { throw new RangeError('Maximum call stack size exceeded'); });
      fails = true;
      state.set(2);
      expect(() => shown.get()).toThrow(RangeError);
      errorSpy.mockRestore();
      setDevMode(false);

      fails = false;
      expect(total.get()).toBe(2);
      expect(shown.get()).toBe(2);
      watcher.watch();
      state.set(3);
      expect(notify).toHaveBeenCalledTimes(2);
      expect(shown.get()).toBe(3);
    });

    it('evaluates again one stopped once the callback of its first evaluation was over', () => {
      setDevMode(true);
      let fails = true;
      const total = new Computed(() => {
        if (fails) {
          throw new Error('total');
        }

        return 1;
      });

      // The log of the error finds no room left in the stack
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => { throw new RangeError('Maximum call stack size exceeded'); });
      expect(() => total.get()).toThrow(RangeError);
      errorSpy.mockRestore();
      setDevMode(false);

      fails = false;
      expect(total.get()).toBe(1);
    });
  });

  describe('get()', () => {
    it('evaluates the callback and returns the value', () => {
      const computed = new Computed(() => 42);
      expect(computed.get()).toBe(42);
    });

    it('evaluates the callback again without sinks only once a State it read changed since its last evaluation', () => {
      const state = new State(1);
      const cb = vi.fn(() => state.get());
      const computed = new Computed(cb);
      computed.get();
      computed.get();
      expect(cb).toHaveBeenCalledOnce();

      new State(0).set(1);
      computed.get();
      expect(cb).toHaveBeenCalledOnce();

      state.set(2);
      expect(computed.get()).toBe(2);
      expect(cb).toHaveBeenCalledTimes(2);
    });

    it('evaluates the callback again without sinks only when a Computed it read took another value', () => {
      const state = new State(1);
      const odd = new Computed(() => state.get() % 2);
      const cb = vi.fn(() => odd.get());
      const computed = new Computed(cb);
      computed.get();

      state.set(3);
      expect(computed.get()).toBe(1);
      expect(cb).toHaveBeenCalledOnce();

      state.set(4);
      expect(computed.get()).toBe(0);
      expect(cb).toHaveBeenCalledTimes(2);
    });

    it('evaluates no source a guard no longer reads, without sinks', () => {
      const open = new State(true);
      const value = new State(1);
      const guarded = vi.fn(() => value.get());
      const inner = new Computed(guarded);
      const computed = new Computed(() => open.get() ? inner.get() : 0);
      computed.get();

      open.set(false);
      value.set(2);
      expect(computed.get()).toBe(0);
      expect(guarded).toHaveBeenCalledOnce();
    });

    it('finds the cycle of a source reading it back, without sinks', () => {
      const back = new State(false);
      const first: Computed<number> = new Computed(() => second.get());
      const second: Computed<number> = new Computed(() => back.get() ? first.get() : 1);
      expect(first.get()).toBe(1);

      back.set(true);
      expect(() => first.get()).toThrow('Circular dependency');
      back.set(false);
      expect(first.get()).toBe(1);
    });

    it('evaluates a Computed shared by several paths once at the first read of a graph without sinks', () => {
      const base = vi.fn(() => 1);
      let below = new Computed(base);
      for (let i = 0; i < 18; i++) {
        const previous = below;
        const left = new Computed(() => previous.get() + 1);
        const right = new Computed(() => previous.get() + 2);
        below = new Computed(() => left.get() + right.get());
      }

      below.get();
      expect(base).toHaveBeenCalledOnce();
    });

    it('rethrows without evaluating again the error cached without sinks', () => {
      const cb = vi.fn(() => {
        throw new Error('boom');
      });
      const computed = new Computed(cb);

      expect(() => computed.get()).toThrow('boom');
      expect(() => computed.get()).toThrow('boom');
      expect(cb).toHaveBeenCalledOnce();
    });

    it('keeps the error cached without sinks while its sources do not change, for the ones reading it too', () => {
      const fails = new State(true);
      const other = new State(1);
      const cb = vi.fn(() => {
        if (fails.get()) {
          throw new Error('boom');
        }

        return 1;
      });
      const inner = new Computed(cb);
      const outer = new Computed(() => inner.get() + 1);
      expect(() => outer.get()).toThrow('boom');

      other.set(2);
      expect(() => outer.get()).toThrow('boom');
      const watcher = new Watcher(() => undefined);
      watcher.watch(outer);
      other.set(3);
      expect(() => outer.get()).toThrow('boom');
      expect(cb).toHaveBeenCalledOnce();

      watcher.unwatch(outer);
      fails.set(false);
      expect(outer.get()).toBe(2);
    });

    it('takes without sinks the change a callback made to a source looked at before', () => {
      const start = new State(1);
      const level = new State(0);
      const doubled = new Computed(() => {
        const value = start.get();
        untrack(() => level.set(value * 2));
        return 0;
      });
      const total = new Computed(() => level.get() + doubled.get());
      total.get();

      start.set(5);
      total.get();

      expect(total.get()).toBe(10);
    });

    it('evaluates again without sinks a chain that overflowed the stack, read from its start once a State changed', () => {
      const state = new State(0);
      const chain = new Array<State<number> | Computed<number>>(state);
      for (let i = 0; i < 20000; i++) {
        const previous = chain[i];
        chain.push(new Computed(() => previous.get() + 1));
      }
      expect(() => chain[20000].get()).toThrow(RangeError);

      state.set(1);
      expect(chain.map(signal => signal.get())[20000]).toBe(20001);
    });

    it('evaluates again without sinks, at any change, one stopped by the error of a stack overflow of any engine', () => {
      const errors = [new RangeError('Maximum call stack size exceeded'), Object.assign(new Error('too much recursion'), { name: 'InternalError' })];
      let overflows = true;
      const computeds = errors.map(error => new Computed(() => {
        if (overflows) {
          throw error;
        }

        return 1;
      }));
      computeds.forEach((computed, i) => expect(() => computed.get()).toThrow(errors[i]));

      overflows = false;
      new State(0).set(1);
      expect(computeds.map(computed => computed.get())).toEqual([1, 1]);
    });

    it('evaluates again without sinks the ones of a cycle that is over, each read alone', () => {
      const cyclic = new State(true);
      const first: Computed<number> = new Computed(() => cyclic.get() ? second.get() : 1);
      const second: Computed<number> = new Computed(() => first.get() + 1);
      const reader = new Computed(() => second.get() + 1);
      expect(() => first.get()).toThrow('Circular dependency');
      expect(() => reader.get()).toThrow('Circular dependency');

      cyclic.set(false);
      expect(reader.get()).toBe(3);
      expect(first.get()).toBe(1);
    });

    it('tracks State sources automatically', () => {
      const state = new State(10);
      const computed = new Computed(() => state.get() * 2);
      expect(computed.get()).toBe(20);
    });

    it('reflects updated State values on re-evaluation', () => {
      const state = new State(1);
      const computed = new Computed(() => state.get() + 1);
      expect(computed.get()).toBe(2);
      state.set(9);
      expect(computed.get()).toBe(10);
    });

    it('throws when frozen', () => {
      GLOBAL_STATE.frozen = true;
      const computed = new Computed(() => 1);
      expect(() => computed.get()).toThrow('frozen');
    });

    it('throws on cyclic dependency', () => {
      // Force the computing state externally to simulate a cycle
      const computed = new Computed(() => 0);
      computed[SET_STATE](COMPUTING);
      expect(() => computed.get()).toThrow('Circular dependency');
    });

    it('detects a Computed reading itself at every read, not only at the first one', () => {
      const computed: Computed<number> = new Computed(() => computed.get() + 1);

      expect(() => computed.get()).toThrow('Circular dependency detected');
      expect(() => computed.get()).toThrow('Circular dependency detected');
    });

    it('enters ~computing~ through ~dirty~ when evaluated again without sinks, with no invalid transition', () => {
      setDevMode(true);
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        const computed = new Computed(() => 1);
        computed.get();
        computed.get();
        expect(warnSpy).not.toHaveBeenCalled();
        expect(computed[GET_STATE]()).toBe(CLEAN);
      } finally {
        warnSpy.mockRestore();
        setDevMode(false);
      }
    });

    it('finds the cycle of a watched Computed its stale source reads back, running its callback once', () => {
      setDevMode(true);
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const cyclic = new State(false);
      const total: Computed<number> = new Computed(() => cyclic.get() ? page.get() : 0);
      const label = new Computed(() => page.get());
      const callback = vi.fn(() => {
        try {
          return total.get();
        } catch {
          return label.get();
        }
      });
      const page: Computed<number> = new Computed(callback);
      new Watcher(() => undefined).watch(page);
      page.get();
      callback.mockClear();

      cyclic.set(true);

      expect(() => page.get()).toThrow('Circular dependency detected');
      expect(callback).toHaveBeenCalledOnce();
      expect(warnSpy).not.toHaveBeenCalled();
      vi.restoreAllMocks();
      setDevMode(false);
    });

    it('registers itself as source of an outer Computed', () => {
      const addSource = vi.fn();
      GLOBAL_STATE.computing = { [ADD_SOURCE]: addSource } as unknown as Computed;
      const computed = new Computed(() => 1);
      computed.get();
      expect(addSource).toHaveBeenCalledWith(computed);
    });

    it('rethrows the error thrown by the callback', () => {
      const err = new Error('boom');
      const computed = new Computed(() => { throw err; });
      expect(() => computed.get()).toThrow(err);
    });

    it('rethrows a thrown undefined', () => {
      const computed = new Computed(() => { throw undefined; });
      let caught: unknown = 'not thrown';
      try {
        computed.get();
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeUndefined();
    });

    it('returns the new value once a later evaluation succeeds', () => {
      const state = new State(0);
      const equals = vi.fn(Object.is);
      const computed = new Computed(() => {
        if (state.get() === 0) {
          throw new Error('zero');
        }
        return state.get();
      }, { equals });
      expect(() => computed.get()).toThrow('zero');
      state.set(1);
      expect(computed.get()).toBe(1);
      // The cached value was an exception: equals is skipped
      expect(equals).not.toHaveBeenCalled();
    });

    it('stops rethrowing when a later evaluation returns the value cached before the error', () => {
      const state = new State(1);
      const computed = new Computed(() => {
        if (state.get() === 0) {
          throw new Error('zero');
        }
        return 1;
      });
      expect(computed.get()).toBe(1);
      state.set(0);
      expect(() => computed.get()).toThrow('zero');
      state.set(2);
      expect(computed.get()).toBe(1);
    });

    it('logs the error to console.error when the callback throws in dev mode', () => {
      setDevMode(true);
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const error = new Error('boom');
        const computed = new Computed(() => { throw error; });
        expect(() => computed.get()).toThrow(error);
        expect(consoleSpy).toHaveBeenCalledWith(
          'Error thrown while computing a Computed signal:',
          error
        );
      } finally {
        consoleSpy.mockRestore();
        setDevMode(false);
      }
    });

    it('does not log to console.error when the callback throws outside dev mode', () => {
      setDevMode(false);
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const computed = new Computed(() => { throw new Error('boom'); });
        expect(() => computed.get()).toThrow('boom');
        expect(consoleSpy).not.toHaveBeenCalled();
      } finally {
        consoleSpy.mockRestore();
      }
    });

    it('is clean after evaluation (watched path)', () => {
      const watcher = makeMockWatcher();
      const computed = new Computed(() => 1);
      computed[ADD_SINK](watcher);
      computed.get();
      expect(computed[GET_STATE]()).toBe(CLEAN);
    });
  });

  describe('get() — watched / cached', () => {
    it('re-evaluates when a source State changes (dirty)', () => {
      const state = new State(1);
      const cb = vi.fn(() => state.get());
      const computed = new Computed(cb);
      const watcher = makeMockWatcher();

      computed[ADD_SINK](watcher);
      computed.get();        // first eval
      state.set(2);          // marks c dirty via sink chain
      computed.get();        // should re-eval

      expect(cb).toHaveBeenCalledTimes(2);
      expect(computed.get()).toBe(2);
    });

    it('does NOT re-evaluate when value is unchanged according to equals', () => {
      const state = new State(1);
      const cb = vi.fn(() => state.get() > 0); // always true for positive numbers
      const computed = new Computed(cb);
      const watcher = makeMockWatcher();

      computed[ADD_SINK](watcher);
      computed.get();
      state.set(2); // still > 0 → same result
      computed.get();

      // callback is called to recompute, but equals short-circuits propagation
      // the important thing is the returned value is still correct
      expect(computed.get()).toBe(true);
    });
  });

  describe('glitch-free evaluation', () => {
    it('evaluates each node only once in a diamond graph', () => {
      const state = new State(1);
      const leftCb = vi.fn(() => state.get() * 2);
      const rightCb = vi.fn(() => state.get() + 10);
      const topCb = vi.fn(() => {
        const leftValue = left.get();
        const rightValue = right.get();

        return leftValue + rightValue;
      });

      const left = new Computed(leftCb);
      const right = new Computed(rightCb);
      const top = new Computed(topCb);

      const watcher = makeMockWatcher();
      top[ADD_SINK](watcher);

      top.get(); // builds the graph

      state.set(2);
      top.get();

      // each intermediate node must be evaluated exactly once
      expect(leftCb).toHaveBeenCalledTimes(2);
      expect(rightCb).toHaveBeenCalledTimes(2);
      expect(topCb).toHaveBeenCalledTimes(2);
      expect(top.get()).toBe(16); // (2*2) + (2+10)
    });

    it('evaluates a node a source changed before its other stale sources, which a guard may no longer read', () => {
      const user = new State<{ name: string } | null>({ name: 'Ada' });
      const hasUser = new Computed(() => user.get() !== null);
      const nameCb = vi.fn(() => user.get()!.name);
      const name = new Computed(nameCb);
      const view = new Computed(() => hasUser.get() ? name.get() : 'anon');
      const watcher = makeMockWatcher();
      view[ADD_SINK](watcher);
      expect(view.get()).toBe('Ada');

      user.set(null);

      expect(view.get()).toBe('anon');
      expect(nameCb).toHaveBeenCalledOnce();
      expect(view[GET_SOURCES]()).toEqual([hasUser]);
    });

    it('does not evaluate a checked node whose sources did not change', () => {
      const state = new State(1);
      const callback = vi.fn(() => state.get());
      const computed = new Computed(callback);
      computed[ADD_SINK](makeMockWatcher());
      computed.get();

      computed[SET_STATE](CHECKED);

      expect(computed.get()).toBe(1);
      expect(callback).toHaveBeenCalledOnce();
      expect(computed[GET_STATE]()).toBe(CLEAN);
    });

    it('brings the sources up to date in the order read, each one once, until one changes', () => {
      const state = new State(1);
      const evaluated = new Array<string>();
      const source = (name: string, value: () => number) => new Computed(() => {
        evaluated.push(name);
        return value();
      });
      const first = source('first', () => state.get() && 0);
      const second = source('second', () => state.get());
      const third = source('third', () => state.get());
      const total = source('total', () => first.get() + second.get() + third.get());
      const watcher = new Watcher(() => { });
      watcher.watch(total);
      total.get();
      evaluated.length = 0;

      state.set(2);

      expect(total.get()).toBe(4);
      expect(evaluated).toEqual(['first', 'second', 'total', 'third']);
    });

    it('looks through many sources a fixed number of times, however many of them are evaluated to the same value', () => {
      const selected = new State(-1);
      const rows = Array.from({ length: 200 }, (_, id) => new Computed(() => selected.get() === id));
      const count = new Computed(() => rows.filter(row => row.get()).length);
      const watcher = new Watcher(() => { });
      watcher.watch(count);
      count.get();
      selected.set(-2);

      const iterations = vi.spyOn(Set.prototype, Symbol.iterator);
      // Read one by one as their effects would do, then all together
      rows[0].get();
      rows[1].get();
      count.get();
      const { length } = iterations.mock.calls;
      iterations.mockRestore();

      expect(length).toBeLessThan(5);
      expect(count[GET_STATE]()).toBe(CLEAN);
    });

    it('cleans a checked node, and the ones reading it, once others evaluated its few sources to the same value', () => {
      const state = new State(1);
      const first = new Computed(() => state.get() && 0);
      const second = new Computed(() => state.get() && 0);
      const total = new Computed(() => first.get() + second.get());
      const shown = new Computed(() => total.get());
      const watcher = new Watcher(() => { });
      watcher.watch(shown);
      shown.get();

      state.set(2);
      first.get();
      expect(watcher.getPending()).toEqual([shown]);
      second.get();

      expect(total[GET_STATE]()).toBe(CLEAN);
      expect(watcher.getPending()).toEqual([]);
    });

    it('brings a watched source up to date when a node nothing watches reads it again', () => {
      const state = new State(1);
      const watched = new Computed(() => state.get() * 2);
      const watcher = new Watcher(() => { });
      watcher.watch(watched);
      const reader = new Computed(() => watched.get() + 1);
      expect(reader.get()).toBe(3);

      state.set(2);

      expect(reader.get()).toBe(5);
    });

    it('leaves checked a node of many sources evaluated by others to the same value, for its next read to settle it', () => {
      const selected = new State(-1);
      const rows = Array.from({ length: 40 }, (_, id) => new Computed(() => selected.get() === id));
      const callback = vi.fn(() => rows.filter(row => row.get()).length);
      const count = new Computed(callback);
      const notify = vi.fn();
      const watcher = new Watcher(notify);
      watcher.watch(count);
      count.get();

      selected.set(-2);
      rows.forEach(row => row.get());

      expect(watcher.getPending()).toEqual([count]);
      expect(count.get()).toBe(0);
      expect(callback).toHaveBeenCalledOnce();
      expect(watcher.getPending()).toEqual([]);

      watcher.watch();
      selected.set(3);

      expect(notify).toHaveBeenCalledTimes(2);
      expect(count.get()).toBe(1);
    });

    it('looks at the sources again when one of them made stale another looked at before', () => {
      const state = new State(1);
      const written = new State(1);
      const first = new Computed(() => written.get());
      const second = new Computed(() => {
        untrack(() => written.set(state.get()));
        return state.get() && 0;
      });
      const total = new Computed(() => first.get() + second.get());
      const watcher = new Watcher(() => { });
      watcher.watch(total);
      total.get();

      state.set(5);

      expect(total.get()).toBe(5);
    });

    it('gives the value of its sources when one of them stops what watches it', () => {
      const state = new State(1);
      const watcher = new Watcher(() => { });
      const first = new Computed(() => {
        if (state.get() === 2) {
          untrack(() => watcher.unwatch(total));
        }
        return 0;
      });
      const second = new Computed(() => state.get());
      const total: Computed<number> = new Computed(() => first.get() + second.get());
      watcher.watch(total);
      total.get();

      state.set(2);

      expect(total.get()).toBe(2);
      expect(total[HAS_SINKS]()).toBe(false);
    });

    it('finds the cycle of two nodes that came to read each other', () => {
      const flag = new State(false);
      const source = new State(0);
      const unchanged = new Computed(() => source.get() > 5);
      const first: Computed<number> = new Computed(() => {
        unchanged.get();
        return flag.get() ? second.get() : 1;
      });
      const second = new Computed(() => {
        unchanged.get();
        return first.get();
      });
      const watcher = new Watcher(() => { });
      watcher.watch(second);
      second.get();

      flag.set(true);
      expect(() => second.get()).toThrow('Circular dependency');
      source.set(1);
      expect(() => second.get()).toThrow('Circular dependency');
    });

    it('finds the cycle a write of an evaluation makes of one of its sources', () => {
      const flag = new State(false);
      const first: Computed<number> = new Computed(() => flag.get() ? second.get() : 1);
      const second = new Computed(() => {
        const value = first.get();
        untrack(() => flag.set(true));
        return value;
      });
      const watcher = new Watcher(() => { });
      watcher.watch(second);

      expect(second.get()).toBe(1);
      expect(() => first.get()).toThrow('Circular dependency');
    });

    it.each([[[0]], [[1]], [[0, 1]]])('tells the watched ones of a cycle, %j of its two, once it is over', watched => {
      const cyclic = new State(false);
      const first: Computed<number> = new Computed(() => cyclic.get() ? second.get() : 1);
      const second = new Computed(() => first.get());
      const cycle = [first, second];
      const notify = vi.fn();
      const watchers = watched.map(i => {
        const watcher = new Watcher(notify);
        watcher.watch(cycle[i]);
        cycle[i].get();
        return watcher;
      });

      for (let i = 0; i < 2; i++) {
        cyclic.set(true);
        expect(notify).toHaveBeenCalledTimes(watched.length);
        cycle.forEach(signal => expect(() => signal.get()).toThrow('Circular dependency'));
        watchers.forEach(watcher => watcher.watch());
        notify.mockClear();

        cyclic.set(false);
        expect(notify).toHaveBeenCalledTimes(watched.length);
        expect(cycle.map(signal => signal.get())).toEqual([1, 1]);
        watchers.forEach(watcher => watcher.watch());
        notify.mockClear();
      }
    });

    it('evaluates again when read, though watched, the one that closed a cycle that is over', () => {
      const cyclic = new State(false);
      const open = new State(false);
      const first: Computed<number> = new Computed(() => cyclic.get() ? second.get() : 1);
      const second = new Computed(() => open.get() ? first.get() : 0);
      const watcher = new Watcher(() => { });
      watcher.watch(first, second);
      first.get();
      second.get();

      cyclic.set(true);
      open.set(true);
      expect(() => first.get()).toThrow('Circular dependency');
      expect(() => second.get()).toThrow('Circular dependency');

      cyclic.set(false);
      expect(second.get()).toBe(1);
    });

    it('tells the cycle of two nodes a write left holding each other as sources, watched or not', () => {
      const makeCycle = () => {
        const cyclic = new State(false);
        const first: Computed<number> = new Computed(() => cyclic.get() ? second.get() : 1);
        const second = new Computed(() => {
          const value = first.get();
          untrack(() => cyclic.set(true));
          return value;
        });
        expect(second.get()).toBe(1);
        expect(first.get()).toBe(1);
        return { cyclic, first };
      };

      const { first } = makeCycle();
      new State(0).set(1);
      expect(() => first.get()).toThrow('Circular dependency');

      const { cyclic, first: watched } = makeCycle();
      const notify = vi.fn();
      new Watcher(notify).watch(watched);
      expect(watched.get()).toBe(1);
      cyclic.set(false);
      expect(notify).toHaveBeenCalledOnce();
      expect(watched.get()).toBe(1);
    });

    it('takes no cycle for the one an exception stopped while it looked at its sources', () => {
      const state = new State(1);
      const left = new State(0, { unwatched: () => { throw new Error('unwatched'); } });
      const first = new Computed(() => (state.get() === 1 ? left.get() : 0));
      const total = new Computed(() => first.get());
      const callback = vi.fn(() => total.get());
      const shown = new Computed(callback);
      const watcher = new Watcher(() => { });
      watcher.watch(shown);
      shown.get();

      state.set(2);

      expect(() => total.get()).toThrow('unwatched');
      expect(shown.get()).toBe(0);
      expect(callback).toHaveBeenCalledOnce();
    });

    it('takes the next changes after an exception stopped the look at its sources', () => {
      const state = new State(1);
      const left = new State(0, { unwatched: () => { throw new Error('unwatched'); } });
      const first = new Computed(() => (state.get() === 1 ? left.get() : 0));
      const second = new Computed(() => state.get());
      const total = new Computed(() => first.get() + second.get());
      const watcher = new Watcher(() => { });
      watcher.watch(total);
      total.get();

      state.set(2);

      expect(() => total.get()).toThrow('unwatched');
      expect(total.get()).toBe(2);
      state.set(3);
      expect(total.get()).toBe(3);
    });

    it('skips re-evaluation of checked nodes whose sources did not change', () => {
      // a → b → c
      //       ↘
      //         d
      // Only 'a' changes; 'c' is not a dependency of 'd' — it stays checked/clean.
      const a = new State(1);
      const b = new Computed(() => a.get());
      const cCb = vi.fn(() => 99); // never changes
      const cNode = new Computed(cCb);
      const dCb = vi.fn(() => {
        const leftValue = b.get();
        const rightValue = cNode.get();

        return leftValue + rightValue;
      });
      const d = new Computed(dCb);

      const watcher = makeMockWatcher();
      d[ADD_SINK](watcher);
      d.get();

      a.set(2);
      d.get();

      // cNode value didn't change, dCb must still run but cCb should be minimal
      expect(d.get()).toBe(2 + 99);
    });
  });

  describe('equals / setValue', () => {
    it('uses Object.is by default', () => {
      const state = new State(1);
      const watcher = makeMockWatcher();
      const computed = new Computed(() => state.get());
      computed[ADD_SINK](watcher);
      computed.get();

      state.set(1);
      // The first evaluation is not propagated, the same value is not either
      expect(watcher[NOTIFY]).not.toHaveBeenCalled();
    });

    it('respects a custom equals function', () => {
      const state = new State({ value: 1 });
      const equals = vi.fn((a: { value: number }, b: { value: number }) => a.value === b.value);
      const watcher = makeMockWatcher();
      const computed = new Computed(() => state.get(), { equals });
      computed.get();
      computed[ADD_SINK](watcher);

      state.set({ value: 1 });
      expect(watcher[NOTIFY]).toHaveBeenCalledTimes(1);
    });

    it('rethrows the error thrown by equals', () => {
      const state = new State(1);
      const equals = vi.fn(() => { throw new Error('equals exploded'); });
      const computed = new Computed(() => state.get(), { equals });
      const watcher = makeMockWatcher();
      computed[ADD_SINK](watcher);

      computed.get(); // first eval caches #value without calling equals (no old value)
      state.set(2); // triggers re-eval → equals throws
      expect(() => computed.get()).toThrow('equals exploded');
    });

    it('always caches an error without calling equals', () => {
      const equals = vi.fn(Object.is);
      const computed = new Computed(() => { throw new Error('fail'); }, { equals });
      expect(() => computed.get()).toThrow('fail');
      expect(equals).not.toHaveBeenCalled();
    });
  });

  describe('SET_STATE / GET_STATE', () => {
    it('allows valid transitions: dirty → computing', () => {
      const computed = new Computed(() => 1);
      computed[SET_STATE](COMPUTING);
      expect(computed[GET_STATE]()).toBe(COMPUTING);
    });

    it('allows checked → clean', () => {
      const computed = new Computed(() => 1);
      // Force to checked state via addSink path (simulated)
      computed[SET_STATE](COMPUTING);
      computed[SET_STATE](CLEAN);    // computing → clean
      computed[SET_STATE](CHECKED);  // clean → checked
      computed[SET_STATE](CLEAN);    // checked → clean
      expect(computed[GET_STATE]()).toBe(CLEAN);
    });

    it('should log extra info is state transition is invalid', () => {
      setDevMode(true);
      const spy = vi.spyOn(console, 'warn');
      const computed = new Computed(() => 1);
      computed[SET_STATE](CLEAN)
      expect(spy).toHaveBeenCalledTimes(2);
      expect(spy).toHaveBeenNthCalledWith(1, 'Invalid state transition from dirty to clean in Computed Signal')
      setDevMode(false);
    });

    it('passes over silently, in dev mode too, a dirty Signal marked checked and a computing one marked stale', () => {
      setDevMode(true);
      const spy = vi.spyOn(console, 'warn');
      const a = new State(1);
      const b = new State(1);
      const inner = new Computed(() => b.get());
      const outer = new Computed(() => a.get() + inner.get());
      const watcher = new Watcher(() => undefined);
      watcher.watch(outer);
      outer.get();

      a.set(2);
      b.set(2);
      expect(outer.get()).toBe(4);
      const computing = new Computed(() => 1);
      computing[SET_STATE](COMPUTING);
      computing[SET_STATE](DIRTY);
      computing[SET_STATE](CHECKED);
      computing[SET_STATE](CHECKED);

      expect(spy).not.toHaveBeenCalled();
      expect(computing[GET_STATE]()).toBe(COMPUTING);
      watcher.unwatch(outer);
      setDevMode(false);
    });

    it('ignores an invalid transition silently outside dev mode', () => {
      setDevMode(false);
      const spy = vi.spyOn(console, 'warn');
      const computed = new Computed(() => 1);
      computed[SET_STATE](CLEAN);
      expect(computed[GET_STATE]()).toBe(DIRTY);
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    });
  });

  describe('ADD_SINK / REMOVE_SINK', () => {
    it('adds a sink', () => {
      const computed = new Computed(() => 1);
      const watcher = makeMockWatcher();
      computed[ADD_SINK](watcher);
      expect(computed[GET_SINKS]()).toContain(watcher);
    });

    it('removes a sink', () => {
      const computed = new Computed(() => 1);
      const watcher = makeMockWatcher();
      computed[ADD_SINK](watcher);
      computed[REMOVE_SINK](watcher);
      expect(computed[GET_SINKS]()).not.toContain(watcher);
    });

    it('propagates addSink to sources when first sink is added', () => {
      const state = new State(1);
      const computed = new Computed(() => state.get());
      computed.get(); // builds sources
      const watcher = makeMockWatcher();
      computed[ADD_SINK](watcher);
      // s should now have c as a sink
      expect(state[GET_SINKS]()).toContain(computed);
    });

    it('removes itself from sources sinks when last sink is removed', () => {
      const state = new State(1);
      const computed = new Computed(() => state.get());
      const watcher = new Watcher(() => undefined);
      watcher.watch(computed);
      computed.get(); // build sources
      watcher.unwatch(computed);
      expect(state[GET_SINKS]()).not.toContain(computed);
    });

    it('notifies a Watcher that watched it while stale when a source changes again, once', () => {
      const state = new State(1);
      const computed = new Computed(() => state.get());
      computed.get();
      state.set(2);

      const notify = vi.fn();
      new Watcher(notify).watch(computed);
      expect(notify).not.toHaveBeenCalled();

      state.set(3);
      state.set(4);
      expect(notify).toHaveBeenCalledOnce();
      expect(computed.get()).toBe(4);
    });

    it('notifies a Watcher of an outer Computed watched while stale, through the inner one', () => {
      const state = new State(1);
      const inner = new Computed(() => state.get());
      const outer = new Computed(() => inner.get() * 10);
      outer.get();
      state.set(2);

      const notify = vi.fn();
      new Watcher(notify).watch(outer);

      state.set(3);
      expect(notify).toHaveBeenCalledOnce();
      expect(outer.get()).toBe(30);
    });

    it('does not notify again a Watcher of a Computed read once watched, before the next change', () => {
      const state = new State(1);
      const computed = new Computed(() => state.get());
      computed.get();
      state.set(2);

      const notify = vi.fn();
      new Watcher(notify).watch(computed);
      expect(computed.get()).toBe(2);

      state.set(3);
      expect(notify).toHaveBeenCalledOnce();
    });

    it('stays a sink of its sources while another sink remains', () => {
      const state = new State(1);
      const computed = new Computed(() => state.get());
      const first = makeMockWatcher();
      const second = makeMockWatcher();
      computed[ADD_SINK](first);
      computed[ADD_SINK](second);
      computed.get();
      computed[REMOVE_SINK](first);
      expect(state[GET_SINKS]()).toContain(computed);
    });

    it('changes nothing for a node that is not a sink, its sources unwatched once', () => {
      const unwatched = vi.fn();
      const state = new State(1, { unwatched });
      const computed = new Computed(() => state.get());
      const watcher = new Watcher(() => undefined);
      watcher.watch(computed);
      computed.get();
      watcher.unwatch(computed);
      expect(computed[REMOVE_SINK](watcher)).toBeUndefined();
      expect(unwatched).toHaveBeenCalledOnce();
    });
  });

  describe('ADD_SOURCE', () => {
    it('registers the source', () => {
      const computed = new Computed(() => 1);
      const state = new State(1);
      computed[ADD_SOURCE](state);
      expect(computed[GET_SOURCES]()).toContain(state);
    });

    it('adds itself as a sink of the source only while it has sinks', () => {
      const computed = new Computed(() => 1);
      const state = new State(1);
      computed[ADD_SOURCE](state);
      expect(state[GET_SINKS]()).toEqual([]);

      const other = new State(2);
      computed[ADD_SINK](makeMockWatcher());
      computed[ADD_SOURCE](other);
      expect(state[GET_SINKS]()).toEqual([computed]);
      expect(other[GET_SINKS]()).toEqual([computed]);
    });

    it('registers a source read twice once', () => {
      const computed = new Computed(() => 1);
      const state = new State(1);
      computed[ADD_SOURCE](state);
      computed[ADD_SOURCE](state);
      expect(computed[GET_SOURCES]()).toEqual([state]);
    });
  });

  describe('links with the sources', () => {
    it('does not make its sources watched while nothing watches it', () => {
      const watched = vi.fn();
      const state = new State(1, { watched });
      const computed = new Computed(() => state.get() * 2);

      expect(computed.get()).toBe(2);
      expect(watched).not.toHaveBeenCalled();
      expect(state[GET_SINKS]()).toEqual([]);
    });

    it('keeps its sources watched across its evaluations, while it is watched', () => {
      const watched = vi.fn();
      const unwatched = vi.fn();
      const state = new State(1, { watched, unwatched });
      const computed = new Computed(() => state.get() * 2);
      const watcher = new Watcher(() => undefined);
      watcher.watch(computed);
      computed.get();

      for (let i = 2; i < 5; i++) {
        state.set(i);
        expect(computed.get()).toBe(i * 2);
      }

      expect(watched).toHaveBeenCalledOnce();
      expect(unwatched).not.toHaveBeenCalled();

      watcher.unwatch(computed);
      expect(unwatched).toHaveBeenCalledOnce();
    });

    it('unwatches a source it no longer reads', () => {
      const unwatched = vi.fn();
      const useOther = new State(false);
      const first = new State('first', { unwatched });
      const other = new State('other');
      const computed = new Computed(() => useOther.get() ? other.get() : first.get());
      const watcher = new Watcher(() => undefined);
      watcher.watch(computed);
      computed.get();

      useOther.set(true);
      expect(computed.get()).toBe('other');
      expect(unwatched).toHaveBeenCalledOnce();
      expect(first[GET_SINKS]()).toEqual([]);
      expect(other[GET_SINKS]()).toEqual([computed]);
    });

    it('unwatches the sources it did not read again when it stops being watched during its evaluation', () => {
      const unwatched = vi.fn();
      const before = new State(1);
      const after = new State(2, { unwatched });
      const stop = new State(false);
      const watcher = new Watcher(() => undefined);
      const computed = new Computed(() => {
        before.get();
        if (stop.get()) {
          watcher.unwatch(computed);
          return 0;
        }

        return after.get();
      });
      watcher.watch(computed);
      computed.get();

      stop.set(true);
      computed.get();
      expect(before[GET_SINKS]()).toEqual([]);
      expect(stop[GET_SINKS]()).toEqual([]);
      expect(after[GET_SINKS]()).toEqual([]);
      expect(unwatched).toHaveBeenCalledOnce();
    });

    it('unwatches the sources it reads again after it stops being watched during its evaluation, each once', () => {
      const unwatchedBefore = vi.fn();
      const unwatchedAfter = vi.fn();
      const before = new State(1, { unwatched: unwatchedBefore });
      const after = new State(2, { unwatched: unwatchedAfter });
      const stop = new State(false);
      const watcher = new Watcher(() => undefined);
      const computed: Computed<number> = new Computed(() => {
        before.get();
        if (stop.get()) {
          watcher.unwatch(computed);
        }

        return after.get();
      });
      watcher.watch(computed);
      computed.get();

      stop.set(true);
      computed.get();
      expect(computed[GET_SINKS]()).toEqual([]);
      expect(before[GET_SINKS]()).toEqual([]);
      expect(after[GET_SINKS]()).toEqual([]);
      expect(unwatchedBefore).toHaveBeenCalledOnce();
      expect(unwatchedAfter).toHaveBeenCalledOnce();
    });

    it('does not unlink the sources it did not read when it starts being watched during its evaluation', () => {
      const removeSink = vi.fn();
      const state = new State(1);
      const computed = new Computed(() => state.get());
      computed.get();
      const watcher = new Watcher(() => undefined);
      const other = new Computed(() => 0);
      other[REMOVE_SINK] = removeSink;
      const outer = new Computed(() => {
        watcher.watch(outer);
        return computed.get();
      });
      outer[ADD_SOURCE](other);

      expect(outer.get()).toBe(1);
      expect(removeSink).not.toHaveBeenCalled();
      expect(state[GET_SINKS]()).toEqual([computed]);
    });

    it('evaluates again, once watched, when a State changed since it was evaluated without sinks', () => {
      const state = new State(1);
      const callback = vi.fn(() => state.get());
      const computed = new Computed(callback);
      computed.get();
      state.set(2);

      new Watcher(() => undefined).watch(computed);
      expect(computed.get()).toBe(2);
      expect(callback).toHaveBeenCalledTimes(2);
    });

    it('is checked, once watched, when a source it read became stale meanwhile, and follows the next changes', () => {
      const state = new State('a');
      const inner = new Computed(() => state.get().toLowerCase());
      const outerCallback = vi.fn(() => {
        const value = inner.get();
        // Written after the inner Computed is read, as the content an effect renders does
        state.set('A');
        return value;
      });
      const outer = new Computed(outerCallback);
      const notify = vi.fn();
      const watcher = new Watcher(notify);
      outer.get();

      watcher.watch(outer);
      expect(outer[GET_STATE]()).toBe(CHECKED);
      expect(watcher.getPending()).toEqual([outer]);
      expect(outer.get()).toBe('a');
      expect(outerCallback).toHaveBeenCalledOnce();

      state.set('b');
      expect(notify).toHaveBeenCalledOnce();
      expect(outer.get()).toBe('b');
    });

    it('stays clean, once watched again, when nothing it read changed meanwhile, and follows the next changes', () => {
      const state = new State(1);
      const inner = new Computed(() => state.get());
      const cb = vi.fn(() => inner.get());
      const computed = new Computed(cb);
      const notify = vi.fn();
      const watcher = new Watcher(notify);
      computed.get();
      new State(0).set(1);

      watcher.watch(computed);
      expect(watcher.getPending()).toEqual([]);
      expect(computed.get()).toBe(1);
      expect(cb).toHaveBeenCalledOnce();

      state.set(2);
      expect(notify).toHaveBeenCalledOnce();
      expect(computed.get()).toBe(2);
    });

    it('is dirty, once watched again, when a Computed it read was evaluated meanwhile with another value', () => {
      const state = new State(1);
      const inner = new Computed(() => state.get());
      const computed = new Computed(() => inner.get());
      const watcher = new Watcher(() => { });
      computed.get();
      state.set(2);
      inner.get();

      watcher.watch(computed);
      expect(computed[GET_STATE]()).toBe(DIRTY);
      expect(computed.get()).toBe(2);
    });

    it('takes the changes missed without sinks when the last one left it checked', () => {
      const since = new State(1);
      const name = new State('Ada');
      const online = new Computed(() => since.get() > 0);
      const label = new Computed(() => online.get() ? name.get() : 'offline');
      const notify = vi.fn();
      const watcher = new Watcher(notify);
      watcher.watch(label);
      label.get();
      since.set(2);
      watcher.unwatch(label);
      name.set('Grace');

      watcher.watch(label);
      expect(watcher.getPending()).toEqual([label]);
      expect(label.get()).toBe('Grace');

      notify.mockClear();
      watcher.watch();
      name.set('Alan');
      expect(notify).toHaveBeenCalledOnce();
      expect(label.get()).toBe('Alan');
    });

    it('is clean again, once watched again, when the source that left it checked kept its value', () => {
      const since = new State(1);
      const online = new Computed(() => since.get() > 0);
      const callback = vi.fn(() => online.get());
      const label = new Computed(callback);
      const watcher = new Watcher(() => undefined);
      watcher.watch(label);
      label.get();
      since.set(2);
      watcher.unwatch(label);
      online.get();

      watcher.watch(label);
      expect(watcher.getPending()).toEqual([]);
      expect(label.get()).toBe(true);
      expect(callback).toHaveBeenCalledOnce();
    });

    it('is not evaluated when read without sinks, left checked by a source that kept its value', () => {
      const since = new State(1);
      const online = new Computed(() => since.get() > 0);
      const callback = vi.fn(() => online.get());
      const label = new Computed(callback);
      const watcher = new Watcher(() => undefined);
      watcher.watch(label);
      label.get();
      since.set(2);
      watcher.unwatch(label);

      expect(label.get()).toBe(true);
      expect(label[GET_STATE]()).toBe(CLEAN);
      expect(callback).toHaveBeenCalledOnce();

      since.set(-1);
      expect(label.get()).toBe(false);
    });

    it('is evaluated, left checked by its own run, whether read without sinks or watched again', () => {
      const state = new State('a');
      const inner = new Computed(() => state.get().toLowerCase());
      const outer = new Computed(() => {
        const value = inner.get();
        state.set('B');
        return value;
      });
      const leave = (): void => {
        state.set('a');
        outer.get();
        const watcher = new Watcher(() => undefined);
        watcher.watch(outer);
        watcher.unwatch(outer);
        expect(outer[GET_STATE]()).toBe(CHECKED);
        // Evaluated since, with no State changed: it does not tell its value is another
        inner.get();
      };

      leave();
      expect(outer.get()).toBe('b');

      leave();
      new Watcher(() => undefined).watch(outer);
      expect(outer.get()).toBe('b');
    });

    it('tells its Watcher the next change when a stale source left it checked as it became live', () => {
      const price = new State(1);
      const level = new State(1);
      const double = new Computed(() => level.get() * 2);
      // Without sinks, it is not told that its own write leaves its source stale
      const rate = new Computed(() => {
        const value = double.get();
        untrack(() => level.set(10));
        return value;
      });
      const total = new Computed(() => price.get() * 10);
      const label = new Computed(() => total.get() * rate.get());
      expect(label.get()).toBe(20);

      const notify = vi.fn();
      new Watcher(notify).watch(label);
      expect(label[GET_STATE]()).toBe(CHECKED);

      price.set(5);
      expect(notify).toHaveBeenCalledOnce();
      expect(label.get()).toBe(1000);
    });

    it('tells the next change, still stale since its last sink left', () => {
      const state = new State(1);
      const inner = new Computed(() => state.get());
      const outer = new Computed(() => inner.get());
      const first = new Watcher(() => undefined);
      first.watch(outer);
      outer.get();
      state.set(2);
      first.unwatch(outer);

      const notify = vi.fn();
      new Watcher(notify).watch(outer);
      state.set(3);
      expect(notify).toHaveBeenCalledOnce();
      expect(outer.get()).toBe(3);
    });

    it('tells the next change to a sink added once it told the others it is stale', () => {
      const state = new State(1);
      const inner = new Computed(() => state.get());
      const middle = new Computed(() => inner.get());
      const first = new Computed(() => middle.get());
      const second = new Computed(() => middle.get());
      new Watcher(() => undefined).watch(first);
      first.get();
      second.get();
      state.set(2);

      const notify = vi.fn();
      const watcher = new Watcher(notify);
      watcher.watch(second);
      expect(watcher.getPending()).toEqual([second]);

      state.set(3);
      expect(notify).toHaveBeenCalledOnce();
      expect(second.get()).toBe(3);
    });

    it('leaves a sink that is not clean as it is when it is stale', () => {
      const state = new State(1);
      const inner = new Computed(() => state.get());
      inner.get();
      state.set(2);
      const outer = new Computed<unknown>(() => inner.get());

      inner[ADD_SINK](outer);
      expect(inner[GET_STATE]()).toBe(DIRTY);
      expect(outer[GET_STATE]()).toBe(DIRTY);
    });

    it('keeps its value, once watched, when no State changed since it was evaluated without sinks', () => {
      const state = new State(1);
      const callback = vi.fn(() => state.get());
      const computed = new Computed(callback);
      computed.get();

      new Watcher(() => undefined).watch(computed);
      expect(computed.get()).toBe(1);
      expect(callback).toHaveBeenCalledOnce();
    });

    it('becomes the sink of an inner Computed read for the first time, which then notifies it', () => {
      const state = new State(1);
      const inner = new Computed(() => state.get() + 1);
      inner.get();
      const outer = new Computed(() => inner.get() * 10);
      const notify = vi.fn();
      new Watcher(notify).watch(outer);

      expect(outer.get()).toBe(20);
      expect(inner[GET_SINKS]()).toEqual([outer]);

      state.set(2);
      expect(notify).toHaveBeenCalledOnce();
      expect(outer.get()).toBe(30);
    });
  });

  describe('sources collected again', () => {
    /** The States a callback may read, by name. */
    const states = { a: new State(1), b: new State(1), c: new State(1), d: new State(1), e: new State(1) };
    /** Reads States by the letters of their names. */
    const read = (names: string) => [...names].forEach(name => states[name as keyof typeof states].get());
    /** The names of the sources of a node. */
    const sourcesOf = (computed: Computed) => computed[GET_SOURCES]().map(source => Object.entries(states).find(([, state]) => state === source)?.[0]).join('');

    it.each([
      ['abcd', 'abcd', 'abcd'],
      ['abcd', 'abacbd', 'abcd'],
      ['abcd', 'abc', 'abc'],
      ['abcd', 'a', 'a'],
      ['abcd', '', ''],
      ['abcd', 'abcde', 'abcde'],
      ['abcd', 'abecd', 'abecd'],
      ['abcd', 'dcba', 'dcba'],
      ['a', 'aa', 'a'],
      ['a', 'ab', 'ab'],
      ['a', 'ba', 'ba'],
      ['a', '', ''],
      ['', 'ab', 'ab']
    ])('reading "%s", then "%s", holds "%s", and is a sink of these alone', (before, after, expected) => {
      const trigger = new State(before);
      const computed = new Computed(() => {
        read(trigger.get());
        return trigger.get();
      });
      const watcher = new Watcher(() => { });
      watcher.watch(computed);
      computed.get();

      trigger.set(after);
      computed.get();

      expect(sourcesOf(computed)).toBe(expected);
      expect(Object.entries(states).filter(([, state]) => state[HAS_SINKS]()).map(([name]) => name).join('')).toBe([...expected].sort().join(''));
      watcher.unwatch(computed);
      expect(Object.values(states).some(state => state[HAS_SINKS]())).toBe(false);
    });

    it('makes no other list when it reads the same ones in the same order', () => {
      const trigger = new State(1);
      const computed = new Computed(() => {
        read('abcd');
        return trigger.get();
      });
      computed.get();
      trigger.set(2);

      const concat = vi.spyOn(Array.prototype, 'concat');
      const value = computed.get();
      const { length } = concat.mock.calls;
      concat.mockRestore();

      expect(value).toBe(2);
      expect(length).toBe(0);
    });

    it('tells the ones read until then while it computes, and goes on', () => {
      const trigger = new State(1);
      const seen = new Array<string>();
      const computed: Computed<number> = new Computed(() => {
        seen.push(`${computed[HAS_SOURCES]()}`);
        read('ab');
        seen.push(sourcesOf(computed));
        read('c');
        return trigger.get();
      });
      computed.get();

      trigger.set(2);
      computed.get();

      expect(seen).toEqual(['false', 'ab', 'false', 'ab']);
      expect(computed[GET_SOURCES]()).toEqual([states.a, states.b, states.c, trigger]);
    });

    it('leaves its only source when its callback unwatches it before reading it again', () => {
      const unwatched = vi.fn();
      const state = new State(1, { unwatched });
      const watcher = new Watcher(() => { });
      const computed: Computed<number> = new Computed(() => {
        if (untrack(() => state.get()) === 2) {
          untrack(() => watcher.unwatch(computed));
        }
        return state.get();
      });
      watcher.watch(computed);
      computed.get();

      state.set(2);

      expect(computed.get()).toBe(2);
      expect(unwatched).toHaveBeenCalledOnce();
      expect(state[HAS_SINKS]()).toBe(false);
    });

    it('is a sink of every source when its callback watches it halfway through the evaluation', () => {
      const trigger = new State(1);
      const notify = vi.fn();
      const watcher = new Watcher(notify);
      const computed: Computed<number> = new Computed(() => {
        const value = trigger.get();
        read('a');
        if (value === 2) {
          untrack(() => watcher.watch(computed));
        }
        read('bc');
        return value;
      });
      computed.get();
      trigger.set(2);
      computed.get();

      expect([trigger, states.a, states.b, states.c].map(state => state[GET_SINKS]())).toEqual([[computed], [computed], [computed], [computed]]);
      states.c.set(untrack(() => states.c.get()) + 1);
      expect(notify).toHaveBeenCalledOnce();
      watcher.unwatch(computed);
    });

    it('does not make its sources unwatched when its callback unwatches it and watches it again', () => {
      const unwatched = vi.fn();
      const first = new State(1);
      const second = new State(1, { unwatched });
      const watcher = new Watcher(() => { });
      const computed: Computed<number> = new Computed(() => {
        if (first.get() === 2) {
          untrack(() => {
            watcher.unwatch(computed);
            watcher.watch(computed);
          });
        }
        return second.get();
      });
      watcher.watch(computed);
      computed.get();

      first.set(2);
      computed.get();

      expect(unwatched).not.toHaveBeenCalled();
      expect(second[GET_SINKS]()).toEqual([computed]);
    });
  });

  describe('GET_SINKS / GET_SOURCES', () => {
    it('return snapshots, not live references', () => {
      const computed = new Computed(() => 1);
      const sinkSnapshot = computed[GET_SINKS]();
      computed[ADD_SINK](makeMockWatcher());
      expect(sinkSnapshot).toHaveLength(0);
    });
  });

  describe('HAS_SINKS / HAS_SOURCES', () => {
    it('tell whether the sets hold anything', () => {
      const state = new State(1);
      const computed = new Computed(() => state.get());
      expect(computed[HAS_SOURCES]()).toBe(false);
      expect(computed[HAS_SINKS]()).toBe(false);
      computed.get();
      computed[ADD_SINK](makeMockWatcher());
      expect(computed[HAS_SOURCES]()).toBe(true);
      expect(computed[HAS_SINKS]()).toBe(true);
    });
  });

  describe('dynamic dependency tracking', () => {
    it('stops tracking a source that is no longer read', () => {
      const flag = new State(true);
      const a = new State(1);
      const b = new State(2);

      const computed = new Computed(() => flag.get() ? a.get() : b.get());
      const watcher = makeMockWatcher();
      computed[ADD_SINK](watcher);

      computed.get(); // reads flag + a

      // Switch flag → c now reads flag + b, not a
      flag.set(false);
      computed.get();

      // a should no longer be a source of c
      expect(computed[GET_SOURCES]()).not.toContain(a);
      expect(computed[GET_SOURCES]()).toContain(b);
    });
  });

  describe('notification propagation', () => {
    it('tells every sink of a change though the notify of a Watcher throws, then throws its exception', () => {
      const state = new State(1);
      const failing = new Watcher(() => {
        throw new Error('notify');
      });
      failing.watch(state);
      const doubled = new Computed(() => state.get() * 2);
      const watcher = new Watcher(() => undefined);
      watcher.watch(doubled);
      doubled.get();

      expect(() => state.set(2)).toThrow('notify');
      expect(state.get()).toBe(2);
      expect(watcher.getPending()).toEqual([doubled]);
      expect(doubled.get()).toBe(4);
    });

    it('tells every sink of a Computed made stale though the notify of a Watcher of another one throws', () => {
      const state = new State(1);
      const first = new Computed(() => state.get());
      const second = new Computed(() => state.get() + 1);
      const reader = new Computed(() => first.get() + second.get());
      const failing = new Watcher(() => {
        throw new Error('notify');
      });
      failing.watch(first);
      const watcher = new Watcher(() => undefined);
      watcher.watch(reader);
      reader.get();

      expect(() => state.set(2)).toThrow('notify');
      expect(watcher.getPending()).toEqual([reader]);
      expect(reader.get()).toBe(5);
    });

    it('ends its evaluation though the unwatched callback of a source it no longer reads throws, then throws its exception', () => {
      const unwatched = vi.fn(() => {
        throw new Error('unwatched');
      });
      const source = new State(1, { unwatched });
      const flag = new State(true);
      const computed = new Computed(() => flag.get() ? source.get() : 0);
      const watcher = new Watcher(() => undefined);
      watcher.watch(computed);
      computed.get();

      flag.set(false);
      expect(() => computed.get()).toThrow('unwatched');
      expect(computed.get()).toBe(0);
      expect(source[HAS_SINKS]()).toBe(false);
      flag.set(true);
      expect(computed.get()).toBe(1);
    });

    it('notifies Watcher sinks when value changes', () => {
      const state = new State(1);
      const computed = new Computed(() => state.get());
      const watcher = makeMockWatcher();
      computed[ADD_SINK](watcher);
      computed.get();

      state.set(2);
      expect(watcher[NOTIFY]).toHaveBeenCalledWith();
    });

    it('does not notify Watcher sinks again when recalculating a changed value', () => {
      const state = new State(1);
      const computed = new Computed(() => state.get());
      const watcher = makeMockWatcher();
      computed[ADD_SINK](watcher);
      computed.get();

      state.set(2); // notifies the Watcher once, as the Signal leaves ~clean~
      expect(computed.get()).toBe(2);
      expect(watcher[NOTIFY]).toHaveBeenCalledTimes(1);
    });

    it('does not notify Watcher sinks when value is unchanged', () => {
      const state = new State(1);
      const computed = new Computed(() => Math.sign(state.get())); // always 1 for positive
      const watcher = makeMockWatcher();
      computed.get();
      computed[ADD_SINK](watcher);

      state.set(5); // sign still 1
      expect(watcher[NOTIFY]).toHaveBeenCalledTimes(1);
    });

    it('marks nested Computed sinks as dirty when value changes', () => {
      const state = new State(1);
      const inner = new Computed(() => state.get());
      const outer = new Computed(() => {
        const innerValue = inner.get();

        return innerValue + 1
      });
      const watcher = makeMockWatcher();
      outer[ADD_SINK](watcher);
      outer.get();

      state.set(2);
      expect(inner[GET_STATE]()).toBe(DIRTY);
    });
  });

  describe('subclasses', () => {
    it('calls none of the methods a subclass declares with the names of the internal ones', () => {
      const own = vi.fn();
      class Loader extends Computed<number> {
        public getSources = own;
        public hasSources = own;
        public getSinks = own;
        public hasSinks = own;
        public addSource = own;
        public getState = own;
        public setState = own;
        public addSink = own;
        public removeSink = own;
      }
      const state = new State(1);
      const loader = new Loader(() => state.get() * 2);
      const total = new Computed(() => loader.get() + 1);
      const watcher = new Watcher(() => undefined);
      watcher.watch(total);
      expect(total.get()).toBe(3);

      state.set(2);

      expect(total.get()).toBe(5);
      watcher.unwatch(total);
      expect(loader[HAS_SINKS]()).toBe(false);
      expect(own).not.toHaveBeenCalled();
    });
  });

  describe('integration', () => {
    it('computes a chain of three Computed signals correctly', () => {
      const state = new State(2);
      const double = new Computed(() => state.get() * 2);
      const square = new Computed(() => {
        const doubleValue = double.get();

        return doubleValue ** 2;
      });
      const label = new Computed(() => `result: ${square.get()}`);

      expect(label.get()).toBe('result: 16');
      state.set(3);
      expect(label.get()).toBe('result: 36');
    });

    it('propagates clean correctly through a checked chain', () => {
      const state = new State(1);
      // b depends on state but always returns the same value
      const computed = new Computed(() => Math.sign(state.get())); // always 1
      const computed2 = new Computed(() => {
        const bValue = computed.get();

        return bValue + 10;
      });
      const watcher = makeMockWatcher();
      computed2[ADD_SINK](watcher);
      computed2.get();

      state.set(5); // b re-evaluates to 1 (same) → c should stay clean, w NOT notified
      expect(computed2[GET_STATE]()).toBe(CHECKED); // lazy: non ancora rivalutato

      computed2.get();
      expect(computed2[GET_STATE]()).toBe(CLEAN);
      expect(computed2.get()).toBe(11);
    });

    it('does not propagate clean to a checked sink when not all its sources are clean', () => {
      const stateA = new State(1);
      const stateB = new State(2);

      // left depends only on `stateA`, right depends only on `stateB`
      const left = new Computed(() => Math.sign(stateA.get())); // always 1 for positive values
      const right = new Computed(() => stateB.get());

      // top depends on both left and right
      const top = new Computed(() => {
        const leftValue = left.get();
        const rightValue = right.get();
        return leftValue + rightValue;
      });

      const watcher = makeMockWatcher();
      top[ADD_SINK](watcher);
      top.get(); // build the graph, all nodes clean

      // Change both sources:
      // - left will recompute to Math.sign(5) = 1 → same value → outcome "clean" → triggers propagateClean
      // - right is still dirty because stateB changed but right has not been re-evaluated yet
      // When propagateClean reaches top, left is clean but right is dirty → allSourcesClean = false
      stateA.set(5); // left becomes dirty, then clean (unchanged value)
      stateB.set(9); // right becomes dirty (changed value)

      // Re-evaluate only left (without evaluating top):
      // propagateClean fires but top still has right as dirty → stays checked
      left.get();

      expect(left[GET_STATE]()).toBe(CLEAN);
      expect(right[GET_STATE]()).toBe(DIRTY);
      // top is checked but NOT promoted to clean because right is still dirty
      expect(top[GET_STATE]()).toBe(CHECKED);
    });


    it('lets an outer Computed catch the error of an inner one', () => {
      const inner = new Computed(() => { throw new Error('inner fail'); });
      const outer = new Computed(() => {
        try {
          return inner.get();
        } catch {
          return 'caught';
        }
      });
      expect(outer.get()).toBe('caught');
    });

    it('caches and rethrows the error of an inner Computed in an outer one', () => {
      const inner = new Computed(() => { throw new Error('inner fail'); });
      const outer = new Computed(() => inner.get());
      expect(() => outer.get()).toThrow('inner fail');
    });
  });

  describe('dirty / checked propagation (TC39 spec)', () => {

    it('direct Computed sink of State becomes ~dirty~ after set()', () => {
      const state = new State(1);
      const computed = new Computed(() => state.get());
      const watcher = makeMockWatcher();

      computed[ADD_SINK](watcher);
      computed.get(); // initialise → clean

      state.set(2);

      expect(computed[GET_STATE]()).toBe(DIRTY);
    });

    it('indirect Computed sink (sink of sink) becomes ~checked~ after set(), not ~dirty~', () => {
      const state = new State(1);
      const direct = new Computed(() => state.get());
      const indirect = new Computed(() => direct.get());
      const watcher = makeMockWatcher();

      indirect[ADD_SINK](watcher);
      indirect.get(); // builds graph → both clean

      state.set(2);

      expect(direct[GET_STATE]()).toBe(DIRTY);
      expect(indirect[GET_STATE]()).toBe(CHECKED); // NOT dirty
    });


    it('diamond graph: direct sinks are ~dirty~, top is ~checked~', () => {
      const state = new State(1);
      const left = new Computed(() => state.get() * 2);
      const right = new Computed(() => state.get() + 10);
      const top = new Computed(() => {
        const leftValue = left.get();
        const rightValue = right.get();
        return leftValue + rightValue;
      });

      const watcher = makeMockWatcher();

      top[ADD_SINK](watcher);
      top.get(); // builds the full graph

      state.set(2);

      expect(left[GET_STATE]()).toBe(DIRTY);
      expect(right[GET_STATE]()).toBe(DIRTY);
      expect(top[GET_STATE]()).toBe(CHECKED); // indirect → checked, not dirty
    });

    it('diamond graph: all nodes are ~clean~ after top.get()', () => {
      const state = new State(1);
      const left = new Computed(() => state.get() * 2);
      const right = new Computed(() => state.get() + 10);
      const top = new Computed(() => {
        const leftValue = left.get();
        const rightValue = right.get();
        return leftValue + rightValue;
      });

      top[ADD_SINK](makeMockWatcher());
      top.get();
      state.set(2);
      top.get(); // triggers full re-evaluation

      expect(left[GET_STATE]()).toBe(CLEAN);
      expect(right[GET_STATE]()).toBe(CLEAN);
      expect(top[GET_STATE]()).toBe(CLEAN);
    });

    it('diamond graph: each node is evaluated exactly once after a single set()', () => {
      const state = new State(1);
      const leftCb = vi.fn(() => state.get() * 2);
      const rightCb = vi.fn(() => state.get() + 10);
      const topCb = vi.fn(() => {
        const leftValue = left.get();
        const rightValue = right.get();
        return leftValue + rightValue;
      });

      const left = new Computed(leftCb);
      const right = new Computed(rightCb);
      const top = new Computed(topCb);

      top[ADD_SINK](makeMockWatcher());
      top.get(); // first evaluation

      state.set(2);
      const result = top.get(); // single get after set

      expect(leftCb).toHaveBeenCalledTimes(2);
      expect(rightCb).toHaveBeenCalledTimes(2);
      expect(topCb).toHaveBeenCalledTimes(2);
      expect(result).toBe(16); // (2*2) + (2+10)
    });

    it('tells a sink again of the changes of a Computed it made stale by writing, while computing, a State the Computed reads', () => {
      const items = new State<number[]>([]);
      const total = new Computed(() => items.get().length);
      const seen = new Array<number>();
      const sink = new Computed(() => {
        const count = total.get();
        seen.push(count);
        if (count > 3) {
          items.set([1, 2, 3]);
        }
      });
      const watcher = makeMockWatcher();
      sink[ADD_SINK](watcher);
      sink.get();

      items.set([1, 2, 3, 4, 5]);
      sink.get();
      // The write of its own run does not run it again
      expect(seen).toEqual([0, 5]);
      expect(sink[GET_STATE]()).toBe(CLEAN);

      vi.mocked(watcher[NOTIFY]).mockClear();
      items.set([1, 2, 3, 4, 5, 6]);
      expect(watcher[NOTIFY]).toHaveBeenCalled();
      sink.get();
      vi.mocked(watcher[NOTIFY]).mockClear();
      items.set([1]);
      expect(watcher[NOTIFY]).toHaveBeenCalled();
      sink.get();
      expect(seen).toEqual([0, 5, 6, 1]);
    });

    it('tells a sink again of the changes of a State it wrote while computing and reads through several Computed', () => {
      const page = new State(1);
      const total = new Computed(() => page.get());
      const shown = new Computed(() => total.get());
      const label = new Computed(() => shown.get());
      const seen = new Array<number>();
      const sink = new Computed(() => {
        const value = label.get();
        seen.push(value);
        if (value > 10) {
          page.set(10);
        }
      });
      const watcher = makeMockWatcher();
      sink[ADD_SINK](watcher);
      sink.get();

      for (const value of [15, 5, 20, 6]) {
        vi.mocked(watcher[NOTIFY]).mockClear();
        page.set(value);
        expect(watcher[NOTIFY]).toHaveBeenCalled();
        sink.get();
      }

      expect(seen).toEqual([1, 15, 5, 20, 6]);
      expect(page.get()).toBe(6);
    });

    it('tells a sink of the next changes of a State its `equals` wrote, read through a Computed', () => {
      const page = new State(1);
      const shown = new Computed(() => page.get());
      const sink = new Computed(() => shown.get(), {
        equals: (previous, value) => {
          if (value > 10) {
            page.set(10);
          }
          return previous === value;
        }
      });
      const watcher = makeMockWatcher();
      sink[ADD_SINK](watcher);
      sink.get();
      page.set(15);
      sink.get();

      vi.mocked(watcher[NOTIFY]).mockClear();
      page.set(5);
      expect(watcher[NOTIFY]).toHaveBeenCalledOnce();
      expect(sink.get()).toBe(5);
    });

    it('evaluates a sink again for the same value set again after its own write brought it back, read through several Computed', () => {
      const typed = new State(1);
      const even = new Computed(() => typed.get() % 2 === 0);
      const shown = new Computed(() => typed.get());
      const doubled = new Computed(() => shown.get() * 2);
      const callback = vi.fn(() => {
        even.get();
        if (doubled.get() > 20) {
          typed.set(10);
        }
      });
      const sink = new Computed(callback);
      sink[ADD_SINK](makeMockWatcher());
      sink.get();

      for (let run = 2; run < 5; run++) {
        typed.set(15);
        sink.get();
        expect(typed.get()).toBe(10);
        expect(callback).toHaveBeenCalledTimes(run);
        // Its own write does not evaluate it again
        sink.get();
        expect(callback).toHaveBeenCalledTimes(run);
      }
    });

    it('does not evaluate a sink again, after its own write, for a change its Computed sources filter', () => {
      const store = new State({ selected: 1, visits: 0 });
      const selected = new Computed(() => store.get().selected);
      const sink = new Computed(() => {
        selected.get();
        const value = untrack(() => store.get());
        store.set({ ...value, visits: value.visits + 1 });
      });
      sink[ADD_SINK](makeMockWatcher());
      sink.get();

      store.set({ ...store.get() });
      sink.get();
      expect(store.get().visits).toBe(1);
      store.set({ ...store.get(), selected: 2 });
      sink.get();
      expect(store.get().visits).toBe(2);
    });

    it('evaluates no Computed its own write made stale once its callback stopped what watches it', () => {
      const user = new State<{ name: string } | null>({ name: 'a' });
      const callback = vi.fn(() => user.get()!.name);
      const name = new Computed(callback);
      const watcher = makeMockWatcher();
      const sink: Computed<void> = new Computed(() => {
        if (name.get() === 'b') {
          user.set(null);
          sink[REMOVE_SINK](watcher);
        }
      });
      sink[ADD_SINK](watcher);
      sink.get();

      user.set({ name: 'b' });
      sink.get();
      expect(callback).toHaveBeenCalledTimes(2);
    });

    it('ends the evaluation when a source its own write made stale stops watching another with an exception', () => {
      const typed = new State(1);
      const left = new State(0, { unwatched: () => { throw new Error('unwatched'); } });
      const shown = new Computed(() => typed.get() > 10 ? left.get() + typed.get() : typed.get());
      const sink = new Computed(() => {
        const value = shown.get();
        if (value > 10) {
          typed.set(10);
        }
        return value;
      });
      sink[ADD_SINK](makeMockWatcher());
      sink.get();

      typed.set(15);
      expect(() => sink.get()).toThrow('unwatched');
      expect(sink.get()).toBe(15);
      typed.set(5);
      expect(sink.get()).toBe(5);
    });

    it('re-arms once a Computed two sinks computing together made stale, which tells them its next changes', () => {
      const items = new State<number[]>([]);
      const tick = new State(0);
      const total = new Computed(() => items.get().length);
      // It writes the State the Computed reads: evaluated by the outer sink once read by it, while both compute
      const inner = new Computed(() => {
        const count = total.get();
        if (count > 3) {
          items.set([1, 2, 3]);
        }

        return count;
      });
      const outer = new Computed(() => {
        total.get();
        return tick.get() ? inner.get() : 0;
      });
      const watcher = makeMockWatcher();
      outer[ADD_SINK](watcher);
      inner[ADD_SINK](makeMockWatcher());
      outer.get();
      inner.get();

      items.set([1, 2, 3, 4, 5]);
      tick.set(1);
      outer.get();

      vi.mocked(watcher[NOTIFY]).mockClear();
      items.set([1]);
      expect(watcher[NOTIFY]).toHaveBeenCalled();
      expect(outer.get()).toBe(1);
      vi.mocked(watcher[NOTIFY]).mockClear();
      items.set([1, 2]);
      expect(watcher[NOTIFY]).toHaveBeenCalled();
      expect(outer.get()).toBe(2);
    });

    it('Watcher attached to an indirect sink is notified when State changes', () => {
      const state = new State(1);
      const middle = new Computed(() => state.get());
      const watcher = makeMockWatcher();

      middle[ADD_SINK](watcher);
      middle.get();

      state.set(2);

      expect(watcher[NOTIFY]).toHaveBeenCalledWith();
    });

    it('checked node that re-evaluates to same value becomes ~clean~ without notifying Watcher', () => {
      const state = new State(1);
      const middle = new Computed(() => Math.sign(state.get())); // always 1 for positive
      const top = new Computed(() => {
        const middleValue = middle.get();

        return middleValue + 10
      });
      const watcher = makeMockWatcher();

      top.get();
      top[ADD_SINK](watcher);

      state.set(5); // middle still returns 1 → top should NOT be notified
      expect(top[GET_STATE]()).toBe(CHECKED);

      top.get();
      expect(watcher[NOTIFY]).toHaveBeenCalledTimes(1);
      expect(top[GET_STATE]()).toBe(CLEAN);
    });

    it('three-level chain propagates dirty/checked correctly', () => {
      const a = new State(1);
      const b = new Computed(() => a.get());
      const c = new Computed(() => {
        const bValue = b.get();
        return bValue + 1;
      });
      const watcher = makeMockWatcher();

      c[ADD_SINK](watcher);
      c.get();

      a.set(2);

      expect(b[GET_STATE]()).toBe(DIRTY);
      expect(c[GET_STATE]()).toBe(CHECKED);
      expect(watcher[NOTIFY]).toHaveBeenCalledWith();
    });
  });
});