import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setDevMode } from '../../utils/dev-mode/dev-mode';
import { GLOBAL_STATE } from '../../utils/globals/globals';
import { GET_SINKS, GET_SOURCES, GET_STATE, HAS_SINKS, HAS_SOURCES, NOTIFY, SET_STATE } from '../../utils/internal-methods/internal-methods';
import { Computed } from '../computed/computed';
import { State } from '../state/state';
import { Watcher } from './watcher';

beforeEach(() => {
  GLOBAL_STATE.frozen = false;
  GLOBAL_STATE.computing = null;
});

describe('Watcher', () => {

  describe('constructor', () => {
    it('starts in ~waiting~ state', () => {
      const watcher = new Watcher(vi.fn());
      expect(watcher[GET_STATE]()).toBe('waiting');
    });

    it('starts with no sources', () => {
      const watcher = new Watcher(vi.fn());
      expect(watcher[GET_SOURCES]()).toHaveLength(0);
    });
  });

  describe('watch()', () => {
    it('transitions to ~watching~ after the first watch call', () => {
      const watcher = new Watcher(vi.fn());
      watcher.watch(new State(1));
      expect(watcher[GET_STATE]()).toBe('watching');
    });

    it('adds signals to the sources set', () => {
      const watcher = new Watcher(vi.fn());
      const state = new State(1);
      watcher.watch(state);
      expect(watcher[GET_SOURCES]()).toContain(state);
    });

    it('can watch multiple signals at once', () => {
      const watcher = new Watcher(vi.fn());
      const state1 = new State(1);
      const state2 = new State(2);
      watcher.watch(state1, state2);
      expect(watcher[GET_SOURCES]()).toEqual(expect.arrayContaining([state1, state2]));
    });

    it('registers itself as a sink of the watched signal', () => {
      const watcher = new Watcher(vi.fn());
      const state = new State(1);
      watcher.watch(state);
      expect(state[GET_SINKS]()).toContain(watcher);
    });

    it('throws when called while frozen', () => {
      GLOBAL_STATE.frozen = true;
      const watcher = new Watcher(vi.fn());
      expect(() => watcher.watch(new State(1))).toThrow('frozen');
    });

    it('can watch a Computed signal', () => {
      const watcher = new Watcher(vi.fn());
      const c = new Computed(() => 1);
      watcher.watch(c);
      expect(watcher[GET_SOURCES]()).toContain(c);
    });

    it('keeps the signals of each Watcher apart, the empty set of the others staying empty', () => {
      const watcher = new Watcher(vi.fn());
      const other = new Watcher(vi.fn());
      const state = new State(1);
      watcher.watch(state);
      expect(watcher[GET_SOURCES]()).toEqual([state]);
      expect(other[GET_SOURCES]()).toEqual([]);
    });

    it('keeps the signals in watch order beyond the ones an array holds', () => {
      const watcher = new Watcher(vi.fn());
      const states = Array.from({ length: 40 }, (_, index) => new State(index));
      watcher.watch(...states);
      expect(watcher[GET_SOURCES]()).toEqual(states);
    });

    it('passes over a signal it watches already, watching the others and re-arming itself', () => {
      const notify = vi.fn();
      const watcher = new Watcher(notify);
      const [first, second] = [new State(1), new State(2)];
      watcher.watch(first);
      first.set(3);
      expect(notify).toHaveBeenCalledOnce();

      watcher.watch(second, first);
      expect(watcher[GET_SOURCES]()).toEqual([first, second]);
      first.set(4);
      expect(notify).toHaveBeenCalledTimes(2);
      watcher.unwatch(first);
      expect(watcher[GET_SOURCES]()).toEqual([second]);
    });
  });

  describe('callbacks throwing', () => {
    /**
     * Three States whose callbacks record what is open, the ones named in `failing` throwing.
     */
    const makeConnections = () => {
      const open = new Set<string>();
      const failing = new Set<string>();
      const states = ['prices', 'news', 'chat'].map(name => new State(0, {
        watched: () => {
          if (failing.has(name)) {
            throw new Error(`opening ${name}`);
          }

          open.add(name);
        },
        unwatched: () => {
          if (failing.has(name)) {
            throw new Error(`closing ${name}`);
          }

          open.delete(name);
        }
      }));

      return { open, failing, states };
    };

    it('leaves every signal though an unwatched callback throws, then throws the first exception', () => {
      const { open, failing, states } = makeConnections();
      const total = new Computed(() => states.reduce((sum, state) => sum + state.get(), 0));
      const outer = new Computed(() => total.get());
      const watcher = new Watcher(vi.fn());
      watcher.watch(outer);
      outer.get();
      expect([...open]).toEqual(['prices', 'news', 'chat']);

      failing.add('prices').add('chat');
      expect(() => watcher.unwatch(outer)).toThrow('closing prices');

      expect([...open]).toEqual(['prices', 'chat']);
      expect(states.some(state => state[HAS_SINKS]())).toBe(false);
      expect(watcher[GET_STATE]()).toBe('waiting');

      failing.clear();
      watcher.watch(...states);
      failing.add('prices');
      expect(() => watcher.unwatch(...states)).toThrow('closing prices');
      expect(watcher[HAS_SOURCES]()).toBe(false);
      expect([...open]).toEqual(['prices']);
    });

    it('watches every signal and is armed though a watched callback throws, then throws the first exception', () => {
      const { open, failing, states } = makeConnections();
      const notify = vi.fn();
      const watcher = new Watcher(notify);
      const total = new Computed(() => states.reduce((sum, state) => sum + state.get(), 0));
      const other = new State(0);
      total.get();

      failing.add('prices').add('chat');
      expect(() => watcher.watch(total, other)).toThrow('opening prices');

      expect([...open]).toEqual(['news']);
      states[2].set(5);
      expect(notify).toHaveBeenCalledOnce();
      expect(total.get()).toBe(5);
      watcher.watch();
      other.set(1);
      expect(notify).toHaveBeenCalledTimes(2);
    });

    it('watches or leaves no signal when one cannot be', () => {
      const state = new State(0);
      const notify = vi.fn();
      const watcher = new Watcher(notify);
      const notSignal = (() => 1) as unknown as State;
      watcher.watch(state);
      state.set(1);

      const other = new State(0);
      expect(() => watcher.watch(other, notSignal)).toThrow('Cannot watch something that is not a signal');
      expect(other[HAS_SINKS]()).toBe(false);
      expect(watcher[GET_STATE]()).toBe('waiting');
      expect(() => watcher.unwatch(state, other)).toThrow('Cannot unwatch');
      expect(watcher[GET_SOURCES]()).toEqual([state]);
    });
  });

  describe('unwatch()', () => {
    it('removes the signal from the sources set', () => {
      const watcher = new Watcher(vi.fn());
      const state = new State(1);
      watcher.watch(state);
      watcher.unwatch(state);
      expect(watcher[GET_SOURCES]()).not.toContain(state);
    });

    it('transitions back to ~waiting~ when all signals are unwatched', () => {
      const watcher = new Watcher(vi.fn());
      const state = new State(1);
      watcher.watch(state);
      watcher.unwatch(state);
      expect(watcher[GET_STATE]()).toBe('waiting');
    });

    it('stays ~watching~ when other signals remain', () => {
      const watcher = new Watcher(vi.fn());
      const state1 = new State(1);
      const state2 = new State(2);
      watcher.watch(state1, state2);
      watcher.unwatch(state1);
      expect(watcher[GET_STATE]()).toBe('watching');
      expect(watcher[GET_SOURCES]()).toEqual([state2]);
    });

    it('watches signals again once every signal is unwatched', () => {
      const watcher = new Watcher(vi.fn());
      const state1 = new State(1);
      const state2 = new State(2);
      watcher.watch(state1);
      watcher.unwatch(state1);
      watcher.watch(state2);
      expect(watcher[GET_SOURCES]()).toEqual([state2]);
      expect(watcher[GET_STATE]()).toBe('watching');
    });

    it('unwatches the signals beyond the ones an array holds, transitioning back to ~waiting~', () => {
      const watcher = new Watcher(vi.fn());
      const states = Array.from({ length: 40 }, (_, index) => new State(index));
      watcher.watch(...states);
      watcher.unwatch(states[0]);
      expect(watcher[GET_SOURCES]()).toEqual(states.slice(1));
      watcher.unwatch(...states.slice(1));
      expect(watcher[GET_SOURCES]()).toEqual([]);
      expect(watcher[GET_STATE]()).toBe('waiting');
      expect(states[39][GET_SINKS]()).not.toContain(watcher);
    });

    it('removes itself from the signal sinks', () => {
      const watcher = new Watcher(vi.fn());
      const state = new State(1);
      watcher.watch(state);
      watcher.unwatch(state);
      expect(state[GET_SINKS]()).not.toContain(watcher);
    });

    it('throws when trying to unwatch a signal that is not being watched', () => {
      const watcher = new Watcher(vi.fn());
      const state = new State(1);
      expect(() => watcher.unwatch(state)).toThrow();
    });

    it('throws when called while frozen', () => {
      const watcher = new Watcher(vi.fn());
      const state = new State(1);
      watcher.watch(state);
      GLOBAL_STATE.frozen = true;
      expect(() => watcher.unwatch(state)).toThrow('frozen');
    });
  });

  describe('notify()', () => {
    it('invokes the notify callback', () => {
      const cb = vi.fn();
      const watcher = new Watcher(cb);
      watcher.watch();
      watcher[NOTIFY]();
      expect(cb).toHaveBeenCalledTimes(1);
    });

    it('calls the notify callback with the Watcher as `this`', () => {
      let thisRef: unknown;
      const cb = vi.fn(function (this: unknown) { thisRef = this; });
      const watcher = new Watcher(cb);
      watcher.watch();
      watcher[NOTIFY]();
      expect(thisRef).toBe(watcher);
    });

    it('freezes the global state while the callback runs', () => {
      let frozenDuring = false;
      const cb = vi.fn(() => { frozenDuring = GLOBAL_STATE.frozen; });
      const watcher = new Watcher(cb);
      watcher.watch();
      watcher[NOTIFY]();
      expect(frozenDuring).toBe(true);
    });

    it('unfreezes after the callback, even if it throws', () => {
      const cb = vi.fn(() => { throw new Error('boom'); });
      const watcher = new Watcher(cb);
      watcher.watch();
      expect(() => watcher[NOTIFY]()).toThrow('boom');
      expect(GLOBAL_STATE.frozen).toBe(false);
    });

    it('logs the error to console.error when the callback throws in dev mode', () => {
      setDevMode(true);
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const error = new Error('boom');
        const cb = vi.fn(() => { throw error; });
        const watcher = new Watcher(cb);
        watcher.watch();
        expect(() => watcher[NOTIFY]()).toThrow('boom');
        expect(consoleSpy).toHaveBeenCalledWith(
          'Error thrown while running a Watcher notify callback:',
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
        const cb = vi.fn(() => { throw new Error('boom'); });
        const watcher = new Watcher(cb);
        watcher.watch();
        expect(() => watcher[NOTIFY]()).toThrow('boom');
        expect(consoleSpy).not.toHaveBeenCalled();
      } finally {
        consoleSpy.mockRestore();
      }
    });

    it('freezes the signals no longer than the callback, though every call overflows the stack at its end', () => {
      const watcher = new Watcher(vi.fn());
      const state = new State(1);
      watcher.watch(state);
      const setState = watcher[SET_STATE].bind(watcher);
      vi.spyOn(watcher, SET_STATE).mockImplementation(newState => {
        if (newState === 'waiting') {
          throw new RangeError('Maximum call stack size exceeded');
        }

        setState(newState);
      });

      state.set(2);

      expect(GLOBAL_STATE.frozen).toBe(false);
      expect(state.get()).toBe(2);
      expect(watcher[GET_STATE]()).toBe('waiting');
    });

    it('transitions to ~waiting~ after the callback runs', () => {
      const watcher = new Watcher(vi.fn());
      watcher.watch(new State(1));
      watcher[NOTIFY]();
      expect(watcher[GET_STATE]()).toBe('waiting');
    });

    it('is called when a watched State changes', () => {
      const cb = vi.fn();
      const watcher = new Watcher(cb);
      const state = new State(1);
      watcher.watch(state);

      cb.mockClear();
      state.set(2);
      expect(cb).toHaveBeenCalledOnce();
    });

    it('is called once for multiple State changes, until watch() re-arms the watcher', () => {
      const cb = vi.fn();
      const watcher = new Watcher(cb);
      const state = new State(1);
      watcher.watch(state);

      // After the first set, watcher goes ~waiting~ → subsequent sets don't
      // re-trigger notify until watch() is called again.
      cb.mockClear();
      state.set(2);
      state.set(3);
      expect(cb).toHaveBeenCalledOnce();

      watcher.watch();
      state.set(4);
      expect(cb).toHaveBeenCalledTimes(2);
    });

    it('is called once for a change reaching it through both a State and a Computed depending on it', () => {
      const cb = vi.fn();
      const watcher = new Watcher(cb);
      const state = new State(1);
      const computed = new Computed(() => state.get());
      watcher.watch(state, computed);
      computed.get();

      state.set(2);
      expect(cb).toHaveBeenCalledOnce();
    });

    it('does nothing while the watcher is ~waiting~', () => {
      const cb = vi.fn();
      const watcher = new Watcher(cb);

      watcher[NOTIFY]();
      expect(cb).not.toHaveBeenCalled();
      expect(watcher[GET_STATE]()).toBe('waiting');
    });

    it('is called when a watched Computed dependency changes', () => {
      const cb = vi.fn();
      const watcher = new Watcher(cb);
      const state = new State(1);
      const computed = new Computed(() => state.get());
      watcher.watch(computed);
      computed.get();

      cb.mockClear();
      state.set(2);
      expect(cb).toHaveBeenCalledOnce();
    });
  });

  describe('getPending()', () => {
    it('returns an empty array when nothing is dirty or checked', () => {
      const watcher = new Watcher(vi.fn());
      const state = new State(1);
      const c = new Computed(() => state.get());
      watcher.watch(c);
      c.get();
      expect(watcher.getPending()).toHaveLength(0);
    });

    it('returns dirty Computed signals', () => {
      const watcher = new Watcher(vi.fn());
      const state = new State(1);
      const c = new Computed(() => state.get());
      watcher.watch(c);
      c.get();

      state.set(2); // c becomes dirty
      expect(watcher.getPending()).toContain(c);
    });

    it('returns checked Computed signals', () => {
      const watcher = new Watcher(vi.fn());
      const state = new State(1);
      const middle = new Computed(() => state.get());
      const top = new Computed(() => middle.get());
      watcher.watch(top);
      top.get();

      state.set(2); // middle dirty, top checked
      expect(watcher.getPending()).toContain(top);
    });

    it('does not return State signals', () => {
      const watcher = new Watcher(vi.fn());
      const state = new State(1);
      watcher.watch(state);
      state.set(2);
      // getPending filters only Computed instances
      expect(watcher.getPending().every(p => p instanceof Computed)).toBe(true);
    });

    it('does not return clean Computed signals', () => {
      const watcher = new Watcher(vi.fn());
      const state = new State(1);
      const c = new Computed(() => Math.sign(state.get())); // always 1 for positive
      watcher.watch(c);
      c.get();

      state.set(5); // c re-evaluates to same value → stays/becomes clean
      c.get();  // pull to resolve
      expect(watcher.getPending()).not.toContain(c);
    });
  });

  describe('GET_STATE / SET_STATE', () => {
    it('allows valid transition: waiting → watching', () => {
      const watcher = new Watcher(vi.fn());
      watcher[SET_STATE]('watching');
      expect(watcher[GET_STATE]()).toBe('watching');
    });

    it('allows valid transition: watching → waiting', () => {
      const watcher = new Watcher(vi.fn());
      watcher[SET_STATE]('watching');
      watcher[SET_STATE]('waiting');
      expect(watcher[GET_STATE]()).toBe('waiting');
    });

    it('ignores invalid transitions silently', () => {
      const watcher = new Watcher(vi.fn()); // waiting
      watcher[SET_STATE]('pending'); // waiting → pending is invalid
      expect(watcher[GET_STATE]()).toBe('waiting');
    });

    it('exit gratefully if state is equal to current state', () => {
      const watcher = new Watcher(vi.fn());
      expect(() => watcher[SET_STATE]('waiting')).not.toThrow();
      expect(watcher[GET_STATE]()).toBe('waiting');
    });

    it('should log extra info is state transition is invalid', () => {
      setDevMode(true);
      const spy = vi.spyOn(console, 'warn');
      const watcher = new Watcher(vi.fn());
      watcher[SET_STATE]('pending')
      expect(spy).toHaveBeenCalledTimes(2);
      expect(spy).toHaveBeenNthCalledWith(1, 'Invalid state transition from waiting to pending in Watcher')
      setDevMode(false);
    });
  });

  describe('GET_SOURCES', () => {
    it('returns a snapshot, not a live reference', () => {
      const watcher = new Watcher(vi.fn());
      const snapshot = watcher[GET_SOURCES]();
      watcher.watch(new State(1));
      expect(snapshot).toHaveLength(0);
    });
  });

  describe('HAS_SOURCES', () => {
    it('tells whether a Signal is watched', () => {
      const watcher = new Watcher(vi.fn());
      const state = new State(1);
      expect(watcher[HAS_SOURCES]()).toBe(false);
      watcher.watch(state);
      expect(watcher[HAS_SOURCES]()).toBe(true);
      watcher.unwatch(state);
      expect(watcher[HAS_SOURCES]()).toBe(false);
    });
  });

  describe('subclasses', () => {
    it('calls its callback, not a method notify() of a subclass', () => {
      const callback = vi.fn();
      const notify = vi.fn();
      class Scheduler extends Watcher {
        public notify = notify;
      }
      const state = new State(1);
      new Scheduler(callback).watch(state);

      state.set(2);
      state.set(3);

      expect(callback).toHaveBeenCalledOnce();
      expect(notify).not.toHaveBeenCalled();
    });
  });

  describe('integration', () => {
    it('full lifecycle: watch → notify → unwatch', () => {
      const events: string[] = [];
      const cb = vi.fn(() => events.push('notify'));
      const watcher = new Watcher(cb);
      const state = new State(1);

      watcher.watch(state);
      events.push('watching');

      state.set(2);
      events.push('after-set');

      watcher.unwatch(state);
      events.push('unwatched');

      expect(events).toEqual(['watching', 'notify', 'after-set', 'unwatched']);
    });

    it('does not notify after unwatch', () => {
      const cb = vi.fn();
      const watcher = new Watcher(cb);
      const state = new State(1);
      watcher.watch(state);
      watcher.unwatch(state);

      cb.mockClear();
      state.set(2);
      expect(cb).not.toHaveBeenCalled();
    });

    it('watching a Computed builds the full dependency chain up to State', () => {
      const watcher = new Watcher(vi.fn());
      const state = new State(1);
      const computed = new Computed(() => state.get());
      watcher.watch(computed);
      computed.get();

      // s should have c as a sink (chain built)
      expect(state[GET_SINKS]()).toContain(computed);
    });
  });
});