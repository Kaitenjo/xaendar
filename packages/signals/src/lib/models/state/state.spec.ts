import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DIRTY } from '../../costants/computed-flags.constant';
import { setDevMode } from '../../utils/dev-mode/dev-mode';
import { GLOBAL_STATE } from '../../utils/globals/globals';
import { ADD_SINK, ADD_SOURCE, GET_SINKS, HAS_SINKS, NOTIFY, REMOVE_SINK, SET_STATE } from '../../utils/internal-methods/internal-methods';
import { UNWATCHED, WATCHED } from '../../utils/watched-symbols/watched-symbols';
import { Computed } from '../computed/computed';
import { State } from './state';

function makeMockWatcher() {
  return {
    [NOTIFY]: vi.fn(),
  } as unknown as import('../watcher/watcher').Watcher;
}

beforeEach(() => {
  GLOBAL_STATE.frozen = false;
  GLOBAL_STATE.computing = null;
});

describe('State', () => {

  describe('constructor', () => {
    it('stores the initial value', () => {
      const state = new State(42);
      expect(state.get()).toBe(42);
    });

    it('accepts any serialisable value as initial value', () => {
      const obj = { a: 1 };
      const state = new State(obj);
      expect(state.get()).toBe(obj);
    });

    it('initialises with an empty sinks set', () => {
      const state = new State(0);
      expect(state[GET_SINKS]()).toHaveLength(0);
    });
  });

  describe('get()', () => {
    it('returns the current value', () => {
      const state = new State('hello');
      expect(state.get()).toBe('hello');
    });

    it('throws when signals are frozen', () => {
      GLOBAL_STATE.frozen = true;
      const state = new State(1);
      expect(() => state.get()).toThrow('Cannot get value while signals are frozen');
    });

    it('registers the state as a source of the currently computing Computed', () => {
      const addSource = vi.fn();
      GLOBAL_STATE.computing = { [ADD_SOURCE]: addSource } as unknown as Computed;

      const state = new State(99);
      state.get();

      expect(addSource).toHaveBeenCalledOnce();
      expect(addSource).toHaveBeenCalledWith(state);
    });

    it('does not call addSource when there is no computing Computed', () => {
      // Should not throw; GLOBAL_STATE.computing is undefined
      const state = new State(1);
      expect(() => state.get()).not.toThrow();
    });
  });

  describe('set()', () => {
    it('updates the value', () => {
      const state = new State(1);
      state.set(2);
      expect(state.get()).toBe(2);
    });

    it('throws when signals are frozen', () => {
      GLOBAL_STATE.frozen = true;
      const state = new State(1);
      expect(() => state.set(2)).toThrow('Cannot set value while signals are frozen');
    });

    it('does not update when new value equals current value (Object.is)', () => {
      const state = new State(5);
      const watcher = makeMockWatcher();
      state[ADD_SINK](watcher);

      state.set(5); // same value
      expect(watcher[NOTIFY]).not.toHaveBeenCalled();
    });

    it('notifies Watcher sinks when value changes', () => {
      const state = new State(1);
      const watcher = makeMockWatcher();
      state[ADD_SINK](watcher);

      state.set(2);
      expect(watcher[NOTIFY]).toHaveBeenCalledOnce();
      expect(watcher[NOTIFY]).toHaveBeenCalledWith();
    });

    it('marks Computed sinks as dirty when value changes', () => {
      const state = new State(1);
      const computed = new Computed(() => state.get() * 2);
      const setStateSpy = vi.spyOn(computed, SET_STATE);
      state[ADD_SINK](computed);

      state.set(2);
      expect(setStateSpy).toHaveBeenCalledOnce();
      expect(setStateSpy).toHaveBeenCalledWith(DIRTY);
    });

    it('notifies multiple sinks', () => {
      const state = new State(0);
      const watcher1 = makeMockWatcher();
      const watcher2 = makeMockWatcher();
      state[ADD_SINK](watcher1);
      state[ADD_SINK](watcher2);

      state.set(1);
      expect(watcher1[NOTIFY]).toHaveBeenCalledOnce();
      expect(watcher2[NOTIFY]).toHaveBeenCalledOnce();
    });

    it('uses a custom equals function', () => {
      // Always returns true → value is never considered changed
      const equals = vi.fn(() => true);
      const state = new State(1, { equals });
      const watcher = makeMockWatcher();
      state[ADD_SINK](watcher);

      state.set(999);
      expect(watcher[NOTIFY]).not.toHaveBeenCalled();
    });

    it('calls equals with the correct arguments', () => {
      const equals = vi.fn(Object.is);
      const state = new State(1, { equals });
      state.set(2);

      expect(equals).toHaveBeenCalledWith(1, 2);
    });

    it('reads its options once, when it is created', () => {
      const options: { equals?: () => boolean } = { equals: () => true };
      const state = new State(1, options);
      options.equals = () => false;

      state.set(2);

      expect(state.get()).toBe(1);
    });

    it('calls equals bound to the signal instance', () => {
      let thisRef: unknown;
      const equals = vi.fn(function (this: unknown) {
        thisRef = this;
        return false;
      });
      const state = new State(1, { equals });
      state.set(2);

      expect(thisRef).toBe(state);
    });
  });

  describe('ADD_SINK', () => {
    it('adds a sink to the sinks set', () => {
      const state = new State(0);
      const watcher = makeMockWatcher();
      state[ADD_SINK](watcher);
      expect(state[GET_SINKS]()).toContain(watcher);
    });

    it('invokes the watched callback the first time a sink is added', () => {
      const watched = vi.fn();
      const state = new State(0, { watched });
      state[ADD_SINK](makeMockWatcher());
      expect(watched).toHaveBeenCalledOnce();
    });

    it('takes the callbacks under the symbols of the proposal too, before the ones under their names', () => {
      const [watched, unwatched, named] = [vi.fn(), vi.fn(), vi.fn()];
      const state = new State(0, { [WATCHED]: watched, [UNWATCHED]: unwatched, watched: named, unwatched: named });
      const watcher = makeMockWatcher();
      state[ADD_SINK](watcher);
      expect(watched.mock.contexts).toEqual([state]);
      state[REMOVE_SINK](watcher);
      expect(unwatched.mock.contexts).toEqual([state]);
      expect(named).not.toHaveBeenCalled();
    });

    it('does not invoke watched callback again for subsequent sinks', () => {
      const watched = vi.fn();
      const state = new State(0, { watched });
      state[ADD_SINK](makeMockWatcher());
      state[ADD_SINK](makeMockWatcher());
      expect(watched).toHaveBeenCalledOnce();
    });

    it('freezes signals while watched callback executes', () => {
      let frozenDuring = false;
      const state = new State(0, {
        watched() {
          frozenDuring = GLOBAL_STATE.frozen;
        },
      });
      state[ADD_SINK](makeMockWatcher());
      expect(frozenDuring).toBe(true);
    });

    it('unfreezes signals after watched callback, even if it throws', () => {
      const state = new State(0, {
        watched() { throw new Error('boom'); },
      });
      expect(() => state[ADD_SINK](makeMockWatcher())).toThrow('boom');
      expect(GLOBAL_STATE.frozen).toBe(false);
    });

    it('logs the error to console.error when the watched callback throws in dev mode', () => {
      setDevMode(true);
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const error = new Error('boom');
        const state = new State(0, { watched() { throw error; } });
        expect(() => state[ADD_SINK](makeMockWatcher())).toThrow('boom');
        expect(consoleSpy).toHaveBeenCalledWith(
          'Error thrown while running a State Signal watched callback:',
          error
        );
      } finally {
        consoleSpy.mockRestore();
        setDevMode(false);
      }
    });

    it('does not log to console.error when the watched callback throws outside dev mode', () => {
      setDevMode(false);
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const state = new State(0, { watched() { throw new Error('boom'); } });
        expect(() => state[ADD_SINK](makeMockWatcher())).toThrow('boom');
        expect(consoleSpy).not.toHaveBeenCalled();
      } finally {
        consoleSpy.mockRestore();
      }
    });
  });

  describe('REMOVE_SINK', () => {
    it('removes the sink from the sinks set', () => {
      const state = new State(0);
      const watcher = makeMockWatcher();
      state[ADD_SINK](watcher);
      state[REMOVE_SINK](watcher);
      expect(state[GET_SINKS]()).not.toContain(watcher);
    });

    it('invokes the unwatched callback when last sink is removed', () => {
      const unwatched = vi.fn();
      const state = new State(0, { unwatched });
      const watcher = makeMockWatcher();
      state[ADD_SINK](watcher);
      state[REMOVE_SINK](watcher);
      expect(unwatched).toHaveBeenCalledOnce();
    });

    it('changes nothing for a node that is not a sink, invoking the unwatched callback once', () => {
      const unwatched = vi.fn();
      const state = new State(0, { unwatched });
      const watcher = makeMockWatcher();
      state[ADD_SINK](watcher);
      state[REMOVE_SINK](watcher);
      state[REMOVE_SINK](watcher);
      expect(unwatched).toHaveBeenCalledOnce();
    });

    it('does not invoke unwatched callback while other sinks remain', () => {
      const unwatched = vi.fn();
      const state = new State(0, { unwatched });
      const watcher1 = makeMockWatcher();
      const watcher2 = makeMockWatcher();
      state[ADD_SINK](watcher1);
      state[ADD_SINK](watcher2);
      state[REMOVE_SINK](watcher1);
      expect(unwatched).not.toHaveBeenCalled();
    });

    it('freezes signals while unwatched callback executes', () => {
      let frozenDuring = false;
      const state = new State(0, {
        unwatched() {
          frozenDuring = GLOBAL_STATE.frozen;
        },
      });
      const watcher = makeMockWatcher();
      state[ADD_SINK](watcher);
      state[REMOVE_SINK](watcher);
      expect(frozenDuring).toBe(true);
    });

    it('unfreezes signals after unwatched callback, even if it throws', () => {
      const state = new State(0, {
        unwatched() { throw new Error('boom'); },
      });
      const watcher = makeMockWatcher();
      state[ADD_SINK](watcher);
      expect(() => state[REMOVE_SINK](watcher)).toThrow('boom');
      expect(GLOBAL_STATE.frozen).toBe(false);
    });

    it('logs the error to console.error when the unwatched callback throws in dev mode', () => {
      setDevMode(true);
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const error = new Error('boom');
        const state = new State(0, { unwatched() { throw error; } });
        const watcher = makeMockWatcher();
        state[ADD_SINK](watcher);
        expect(() => state[REMOVE_SINK](watcher)).toThrow('boom');
        expect(consoleSpy).toHaveBeenCalledWith(
          'Error thrown while running a State Signal unwatched callback:',
          error
        );
      } finally {
        consoleSpy.mockRestore();
        setDevMode(false);
      }
    });

    it('does not log to console.error when the unwatched callback throws outside dev mode', () => {
      setDevMode(false);
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const state = new State(0, { unwatched() { throw new Error('boom'); } });
        const watcher = makeMockWatcher();
        state[ADD_SINK](watcher);
        expect(() => state[REMOVE_SINK](watcher)).toThrow('boom');
        expect(consoleSpy).not.toHaveBeenCalled();
      } finally {
        consoleSpy.mockRestore();
      }
    });

    it('no longer notifies a removed sink on set()', () => {
      const state = new State(0);
      const watcher = makeMockWatcher();
      state[ADD_SINK](watcher);
      state[REMOVE_SINK](watcher);

      state.set(1);
      expect(watcher[NOTIFY]).not.toHaveBeenCalled();
    });
  });

  describe('GET_SINKS', () => {
    it('returns a snapshot array, not the live set', () => {
      const state = new State(0);
      const snapshot = state[GET_SINKS]();
      state[ADD_SINK](makeMockWatcher());
      // The snapshot taken before addSink should still be empty
      expect(snapshot).toHaveLength(0);
    });

    it('lists all currently registered sinks', () => {
      const state = new State(0);
      const watcher1 = makeMockWatcher();
      const watcher2 = makeMockWatcher();
      state[ADD_SINK](watcher1);
      state[ADD_SINK](watcher2);
      expect(state[GET_SINKS]()).toEqual(expect.arrayContaining([watcher1, watcher2]));
    });
  });

  describe('HAS_SINKS', () => {
    it('tells whether a sink is registered', () => {
      const state = new State(0);
      const watcher = makeMockWatcher();
      expect(state[HAS_SINKS]()).toBe(false);
      state[ADD_SINK](watcher);
      expect(state[HAS_SINKS]()).toBe(true);
      state[REMOVE_SINK](watcher);
      expect(state[HAS_SINKS]()).toBe(false);
    });
  });

  describe('integration', () => {
    it('watched → set → unwatched lifecycle fires callbacks in order', () => {
      const calls: string[] = [];
      const state = new State(0, {
        watched()   { calls.push('watched'); },
        unwatched() { calls.push('unwatched'); },
      });
      const watcher = makeMockWatcher();

      state[ADD_SINK](watcher);
      state.set(1);
      state[REMOVE_SINK](watcher);

      expect(calls).toEqual(['watched', 'unwatched']);
    });

    it('adding the same sink twice does not duplicate it', () => {
      const state = new State(0);
      const watcher = makeMockWatcher();
      state[ADD_SINK](watcher);
      state[ADD_SINK](watcher);
      expect(state[GET_SINKS]()).toHaveLength(1);
    });

    it('propagates changes to mixed Computed and Watcher sinks', () => {
      const state = new State(0);
      const watcher  = makeMockWatcher();
      const computed = new Computed(() => state.get() * 2);
      const setStateSpy = vi.spyOn(computed, SET_STATE);
      state[ADD_SINK](watcher);
      state[ADD_SINK](computed);

      state.set(1);
      expect(watcher[NOTIFY]).toHaveBeenCalledOnce();
      expect(setStateSpy).toHaveBeenCalledWith(DIRTY);
    });
  });
});