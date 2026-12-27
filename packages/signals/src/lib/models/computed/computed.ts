/* eslint-disable @typescript-eslint/no-explicit-any */
import { addToSmallSet, deleteFromSmallSet, emptySmallSet, findInSmallSet, forEachInSmallSet, smallSetHas, smallSetSize, smallSetToArray, type SmallSet } from '@xaendar/common';
import { ARMED, CHANGED_WHILE_COMPUTING, CHECKED, CHECKING, CLEAN, COMPUTING, DIRTY, EVALUATED, FAILED, INCOMPLETE, LINKING, ONE_READ, READ_SHIFT, SAME_SOURCES, STATE_BITS } from '../../costants/computed-flags.constant';
import { ComparedCallback } from '../../types/compared-callback.type';
import { ComputedState } from '../../types/computed-state.type';
import { SignalOptions } from '../../types/signal-options.type';
import { DEV_CODE, isDevMode } from '../../utils/dev-mode/dev-mode';
import { forEachSettled } from '../../utils/for-each-settled/for-each-settled';
import { GLOBAL_STATE } from '../../utils/globals/globals';
import { PRIVATE, assertPrivateContext } from '../../utils/private-symbol/private-symbol';
import { walk } from '../../utils/walk/walk';
import { State } from '../state/state';
import { Watcher } from '../watcher/watcher';

/**
 * The names of the states of a Computed, in the order of their numbers, for what dev mode logs.
 */
const STATE_NAMES = ['clean', 'checked', 'dirty', 'computing'];

/**
 * A read-only Signal whose value is derived lazily from other Signals.
 *
 * The value is recomputed only when explicitly read and only if one or more
 * of its (recursive) dependencies have changed since the last evaluation.
 * The result is cached and reused until the Signal becomes stale again.
 *
 * N.B. Deliberate, to save memory: every binding of a page is one of these. What an evaluation leaves is in the bits of one
 * number, the exception it threw in the place of the value, and only a Signal given an `equals` keeps it. The private
 * methods are static, since V8 gives every instance of a class with private instance methods a slot more. Do not add a
 * field, nor a private instance method.
 *
 * @template T The type of the computed value.
 *
 * @see Signal algorithms — "The Signal.Computed class"
 */
export class Computed<T = any> {
  /**
   * The outcome of the last evaluation: the value `#callback` returned, left as it is by one `equals` finds equal, or,
   * while {@link FAILED}, the exception thrown, `undefined` included. Meaningful once {@link EVALUATED}.
   *
   * @internalSlot
   * @see Signal algorithms — "Signal.Computed internal slots"
   */
  #outcome: unknown;
  /**
   * The state of this Signal in the first two bits ({@link STATE_BITS}), then what its evaluations and the changes of its
   * sources left ({@link EVALUATED}, {@link FAILED}, {@link ARMED}, {@link CHANGED_WHILE_COMPUTING}, {@link CHECKING},
   * {@link INCOMPLETE}, {@link LINKING}, {@link SAME_SOURCES}).
   *
   * - `~dirty~`     — value is known to be stale or has never been evaluated.
   * - `~checked~`   — an indirect source changed; may or may not be stale.
   * - `~computing~` — `#callback` is currently executing; guards against cycles.
   * - `~clean~`     — cached value is up-to-date.
   *
   * @internalSlot
   * @see Signal algorithms — "Signal.Computed State machine"
   */
  #flags: number;
  /**
   * The ordered set of Signals read during the last evaluation of `#callback`. An evaluation collects them again, so that
   * the branches no longer taken stop being tracked: it keeps the set it finds as long as it reads the same ones in the
   * same order (see {@link SAME_SOURCES}), and makes another one from the first difference on.
   *
   * May contain both `State` and `Computed` instances.
   *
   * A `SmallSet` (the item alone, an array while it holds few items), since almost every Signal has one or two of them.
   *
   * @internalSlot
   * @see Signal algorithms — "Signal.Computed internal slots"
   */
  #sources: SmallSet<State<unknown> | Computed<unknown>>;
  /**
 * Returns a snapshot of the current sources set for introspection.
 *
 * @param symbol - Private access symbol; rejects calls from outside the library.
 * @returns An array of `State` and `Computed` instances that this Signal depends on.
 * @internal
 */
  public getSources(symbol: symbol): (State<unknown> | Computed<unknown>)[] {
    assertPrivateContext(symbol);
    Computed.#keepSourcesRead(this);
    return smallSetToArray(this.#sources);
  }
  /**
   * Tells whether the sources set holds any Signal, without copying it as {@link getSources} does.
   *
   * N.B. Deliberate: `Signal.subtle.hasSources` runs for every binding of a template, to drop the ones reading no
   * Signal, so it reads the size of the set instead of building an array only to test its length. Do not go back to
   * `getSources(symbol).length`.
   *
   * @param symbol - Private access symbol; rejects calls from outside the library.
   * @returns `true` if at least one Signal is in the set.
   * @internal
   */
  public hasSources(symbol: symbol): boolean {
    assertPrivateContext(symbol);
    Computed.#keepSourcesRead(this);
    return smallSetSize(this.#sources) !== 0;
  }
  /**
   * The set of Signals and Watchers that directly depend on this Signal.
   *
   * Populated only when this Signal is reachable from at least one active
   * `Watcher`. An un-watched `Computed` has an empty sinks set, which allows
   * it to be garbage-collected independently from the rest of the graph.
   *
   * A `SmallSet` (the item alone, an array while it holds few items), since almost every Signal has one or two of them.
   *
   * @internalSlot
   * @see Signal algorithms — "Signal.Computed internal slots"
   * @see Method — `Signal.Computed.prototype.get` (NOTE on sinks)
   */
  #sinks: SmallSet<Computed<unknown> | Watcher>;
  /**
   * Returns a snapshot of the current sinks set for introspection.
   *
   * @param symbol - Private access symbol; rejects calls from outside the library.
   * @returns An array of `Computed` and `Watcher` instances that depend on this Signal.
   * @internal
   */
  public getSinks(symbol: symbol): (Computed<unknown> | Watcher)[] {
    assertPrivateContext(symbol);
    return smallSetToArray(this.#sinks);
  }
  /**
   * Tells whether the sinks set holds any Signal or Watcher, without copying it as {@link getSinks} does.
   *
   * N.B. Deliberate: it reads the size of the set instead of building an array only to test its length, as
   * `hasSources` does. Do not go back to `getSinks(symbol).length`.
   *
   * @param symbol - Private access symbol; rejects calls from outside the library.
   * @returns `true` if at least one sink is in the set.
   * @internal
   */
  public hasSinks(symbol: symbol): boolean {
    assertPrivateContext(symbol);
    return smallSetSize(this.#sinks) !== 0;
  }
  /**
   * The pure function that produces this Signal's value. Evaluated lazily
   * whenever the Signal is read while in a `~dirty~` or `~checked~` state.
   *
   * Called with `this` bound to the `Computed` instance itself so that
   * internal methods (e.g. `addSource`) are accessible if needed.
   * Any exception thrown by this function is caught, cached and rethrown by `get()`.
   *
   * A Signal given an `equals` holds it together with the function: the equality function used to determine whether a
   * newly computed value is meaningfully different from the previously cached one, called as
   * `equals.call(computed, oldValue, newValue)`. It returns `true` if the values are considered equal, in which case no
   * downstream propagation occurs; an exception it throws is cached as the Signal's outcome, treated as `~dirty~`. The
   * others compare with `Object.is`.
   *
   * @internalSlot
   * @see Signal algorithms — "Signal.Computed internal slots"
   * @see Algorithm — "Set Signal value"
   */
  #callback: ((this: Computed) => unknown) | ComparedCallback;
  /**
   * The value of `GLOBAL_STATE.version` at the end of the last evaluation.
   *
   * While this Signal has no sinks it is not notified of the changes of its sources: read, or gaining its first sink, a
   * different global version means that they are to be looked at, one that changed since making its cached value stale.
   * None did: this version is the new one, so that they are looked at once.
   *
   * @internalSlot
   */
  #version: number;
  /**
   * The value of `GLOBAL_STATE.version` at the end of the last evaluation that changed the value.
   *
   * @internalSlot
   */
  #changedAt: number;

  /**
   * Creates a new `Computed` signal.
   *
   * The Signal starts in the `~dirty~` state with an uninitialised value, so
   * `#callback` will be invoked on the first `get()`.
   *
   * @param cb - Pure function evaluated lazily to produce the value.
   *   Receives the `Computed` instance as `this`.
   * @param options - Optional configuration:
   *   - `equals` — custom equality function; defaults to `Object.is`.
   *
   * @see Signal algorithms — "Signal.Computed Constructor"
   */
  constructor(cb: (this: Computed<T>) => T, options?: Pick<SignalOptions<T>, 'equals'>) {
    this.#callback = options?.equals ? { callback: cb, equals: options.equals as unknown as ComparedCallback['equals'] } : cb;
    this.#sources = emptySmallSet();
    this.#sinks = emptySmallSet();
    this.#flags = DIRTY;
    this.#version = GLOBAL_STATE.version;
    this.#changedAt = this.#version;
  }

  /**
   * Returns the current value of this Signal, re-evaluating `#callback` if
   * the cached value may be stale.
   *
   * Registers this Signal as a source of any outer `Computed` currently
   * being evaluated (automatic dependency tracking).
   *
   * If the state is `~checked~`, brings its sources up to date first, depth-first and in the order it read them, and
   * is evaluated again only when one of them changed value; `~dirty~`, it is evaluated right away.
   *
   * @returns The current computed value.
   * @throws The exception thrown by the last evaluation, either by the callback or by `equals`.
   * @throws If `frozen` is `true`.
   * @throws If the Signal is in the `~computing~` state (cyclic dependency).
   *
   * @see Signal algorithms — "Method: Signal.Computed.prototype.get"
   */
  public get(): T {
    if (GLOBAL_STATE.frozen) {
      throw new Error('Cannot get value of a Computed signal while the global state is frozen');
    }

    if ((this.#flags & STATE_BITS) === COMPUTING) {
      Computed.#throwCycle();
    }

    // ~clean~, and no State changed since: the cached value is the one to return
    if (this.#flags & STATE_BITS || this.#version !== GLOBAL_STATE.version) {
      Computed.#refresh(this);
    }

    /*
      Recorded once the value is up to date: when an outer live Computed reads this one for the first time, this one
      becomes live with a fresh value, and its evaluation does not propagate to the outer one while it is computing
    */
    GLOBAL_STATE.computing?.addSource(this, PRIVATE);

    if (this.#flags & FAILED) {
      if (this.#flags & INCOMPLETE) {
        Computed.#markIncomplete();
      }

      throw this.#outcome;
    }

    return this.#outcome as T;
  }

  /**
   * Stops a read closing a cycle, telling the Computed computing, if any, that its sources miss the signal it read.
   *
   * @throws The error of the cycle.
   */
  static #throwCycle(): never {
    Computed.#markIncomplete();
    throw new Error('Circular dependency detected while computing a Computed signal');
  }

  /**
   * Tells the Computed computing, if any, that its sources miss a signal it read (see {@link INCOMPLETE}).
   */
  static #markIncomplete(): void {
    if (GLOBAL_STATE.computing) {
      GLOBAL_STATE.computing.#flags |= INCOMPLETE;
    }
  }

  /**
   * Brings the cached value of a Computed up to date, evaluating its `#callback` when it is stale (see {@link get}).
   *
   * `~checked~`, its sources are brought up to date in the order it read them, each one once, until one changed value:
   * `~dirty~`, it is evaluated and reads again only the sources it still needs. None did: it is `~clean~`. A callback
   * writing a State may have made stale again a source looked at before: then they are looked at again.
   *
   * Without sinks it is not told about the changes of its sources, so it looks at them once a State changed since its last
   * evaluation (the global version is another). Evaluated at every read, a Computed read through several others (diamonds)
   * ran once per path, exponentially, at the first read of a graph. One left `~checked~` by its last sink looks at them
   * too, unless its own evaluation made it so (no State changed since), when they do not tell. One in a cycle, or stopped
   * by a stack overflow, is evaluated again at any change, live or not: a source may be missing from its sources. One that
   * threw anything else is not: its error is kept as a value is.
   *
   * N.B. Deliberate: one pass, never a search from the first source after each evaluation, which cost the square of the
   * sources: a page showing a list as long as the data of a user froze at every change. The loop is written here, not
   * given to `findInSmallSet`: each Computed of a chain takes one frame of the stack, not three, with which a chain of a
   * few thousand, as the running total of a list, overflows it.
   *
   * @param computed - The Computed, not `~computing~`: reading it is a cycle.
   */
  static #refresh(computed: Computed): void {
    const { version } = GLOBAL_STATE;
    const live = smallSetSize(computed.#sinks) !== 0;
    const changed = computed.#version !== version;
    let state = computed.#flags & STATE_BITS;
    if (changed ? computed.#flags & INCOMPLETE : !live && state !== CLEAN) {
      state = DIRTY;
    } else if (changed && !live && state === CLEAN) {
      state = CHECKED;
    }

    if (state === CLEAN) {
      return;
    }

    const checking = computed.#flags & CHECKING;
    try {
      computed.#flags = computed.#flags & ~STATE_BITS | state | CHECKING;
      while ((computed.#flags & STATE_BITS) === CHECKED) {
        const sources = computed.#sources;
        const size = smallSetSize(sources);
        const items = sources instanceof Set ? sources.values() : undefined;
        for (let i = 0; i < size && (computed.#flags & STATE_BITS) === CHECKED; i++) {
          const source = items ? items.next().value! : Array.isArray(sources) ? sources[i] : sources as State | Computed;
          if (source instanceof Computed) {
            if ((source.#flags & STATE_BITS) === COMPUTING) {
              /*
                A cycle for the one computing, which gets the error: this one stays stale, with the sources it had, and is
                evaluated once that one is. Evaluated here, it would lose the source closing the cycle, and nothing would
                tell it that the cycle is over
              */
              Computed.#throwCycle();
            }

            // Being brought up to date by a read not over yet, it is in a cycle, which the callback finds
            source.#flags & CHECKING ? Computed.#computeValue(computed) : Computed.#refresh(source);
          }

          // Live, it was told of the changes it is to be evaluated for, not of the ones its own evaluation made
          if (!live && Computed.#changedMeanwhile(source, computed)) {
            computed.#flags = computed.#flags & ~STATE_BITS | DIRTY;
          }
        }

        if ((computed.#flags & STATE_BITS) === CHECKED) {
          if (smallSetSize(computed.#sinks) === 0) {
            // A callback of a source stopped the effect watching it: its sources no longer tell it
            live ? Computed.#refresh(computed) : Computed.#settleClean(computed, version);
          } else if (!findInSmallSet(computed.#sources, Computed.#isNotClean, undefined)) {
            Computed.#settleClean(computed, version);
            Computed.#propagateClean(computed);
          }
        }
      }

      if ((computed.#flags & STATE_BITS) !== CLEAN) {
        Computed.#computeValue(computed);
      }
    } finally {
      /*
        N.B. Deliberate: assignments, never a call, which would overflow too after a stack overflow. Left on, the flag
        would be a cycle for the next reads, as ~computing~ would: stopped after its callback, or in the log of its error,
        this one is stale, evaluated again by the next read, whose outcome its sinks take whatever it is
      */
      const flags = computed.#flags;
      computed.#flags = ((flags & STATE_BITS) === COMPUTING ? flags & EVALUATED | FAILED | DIRTY | ARMED | INCOMPLETE : flags & ~CHECKING) | checking;
    }
  }

  /**
   * Registers a Signal as a source of this `Computed`, discovered during the
   * execution of `#callback`.
   *
   * If this `Computed` is currently being watched (has at least one sink),
   * the source is also informed of this Signal as a new sink, building the
   * live push-notification chain upward.
   *
   * @param source - The Signal read during evaluation.
   * @param symbol - Private access symbol; rejects calls from outside the library.
   * @internal
   */
  public addSource(source: State | Computed, symbol: symbol) {
    assertPrivateContext(symbol);
    if (this.#flags & SAME_SOURCES) {
      const read = this.#flags >> READ_SHIFT;
      const sources = this.#sources;
      // Where the previous evaluation read it: at the next place, it is the source expected, before it was read already
      const place = Array.isArray(sources) ? sources[read] === source ? read : sources.indexOf(source) : sources === source ? 0 : -1;
      if (place === read) {
        this.#flags += ONE_READ;
        return;
      }

      if (place !== -1 && place < read) {
        return;
      }

      Computed.#keepSourcesRead(this);
    }

    // A source read again leaves the size unchanged: the set is looked through once
    const size = smallSetSize(this.#sources);
    this.#sources = addToSmallSet(this.#sources, source);
    if (smallSetSize(this.#sources) === size) {
      return;
    }

    // A source read in the previous evaluation already has this Signal as a sink: adding it again changes nothing
    if (smallSetSize(this.#sinks)) {
      source.addSink(this, PRIVATE);
    }
  }

  /**
   * Leaves in the sources of a Computed computing only the ones its evaluation read, when they still are the ones of the
   * previous evaluation (see {@link SAME_SOURCES}): the next ones read are added to them.
   *
   * @param computed - The Computed; any other one is left as it is.
   * @returns `true` when the evaluation read all the ones of the previous evaluation, and no other.
   */
  static #keepSourcesRead(computed: Computed): boolean {
    if (!(computed.#flags & SAME_SOURCES)) {
      return false;
    }

    const read = computed.#flags >> READ_SHIFT;
    computed.#flags &= SAME_SOURCES - 1;
    if (read === smallSetSize(computed.#sources)) {
      return true;
    }

    // Another set, never this one cut: the evaluation leaves its sources no longer read once it is over
    const sources = computed.#sources as State[];
    computed.#sources = read === 0 ? emptySmallSet() : read === 1 ? sources[0] : sources.slice(0, read);
    return false;
  }

  /**
   * Returns the current evaluation state of this Signal.
   *
   * @param symbol - Private access symbol; rejects calls from outside the library.
   * @internal
   * @see Signal algorithms — "Signal.Computed State machine"
   */
  public getState(symbol: symbol): ComputedState {
    assertPrivateContext(symbol);
    return (this.#flags & STATE_BITS) as ComputedState;
  }

  /**
   * Transitions this Signal to a new evaluation state.
   *
   * A transition the state machine does not have, which only a mistake of the polyfill can ask for, is ignored, and
   * logged in dev mode: a build for production does not check it.
   *
   * @param newState - The target state.
   * @param symbol - Private access symbol; rejects calls from outside the library.
   * @internal
   * @see Signal algorithms — "Signal.Computed State machine"
   */
  public setState(newState: ComputedState, symbol: symbol): void {
    assertPrivateContext(symbol);
    const state = this.#flags & STATE_BITS;

    if (newState === CLEAN || newState === COMPUTING) {
      if (DEV_CODE && !isValidTransition(state, newState)) {
        if (isDevMode()) {
          console.warn(`Invalid state transition from ${STATE_NAMES[state]} to ${STATE_NAMES[newState]} in Computed Signal`);
          console.warn(new Error().stack)
        }
        return;
      }

      this.#flags = this.#flags & ~STATE_BITS | newState;
      return;
    }

    if (Computed.#markStale(this, newState)) {
      walk(this.#sinks, Computed.#tellSink);
    }
  }

  /**
   * Makes a Computed `~checked~` or `~dirty~`, a source having changed. The state changes before the sinks are told: a
   * Watcher whose notify throws does not keep this Signal, nor the next sinks, from the change. A `~dirty~` Signal stays
   * `~dirty~` when another source changes.
   *
   * @param computed - The Computed.
   * @param newState - The target state.
   * @returns `true` when its sinks are to be told: it was `~clean~`, or one was not told yet (see {@link ARMED}).
   */
  static #markStale(computed: Computed, newState: typeof CHECKED | typeof DIRTY): boolean {
    const state = computed.#flags & STATE_BITS;
    /*
      A source changed while this Signal computes: its run is not done again. A State tells the next change by itself, a
      Computed left stale must be made to (see `#computeValue`)
    */
    if (state === COMPUTING) {
      if (newState === CHECKED) {
        computed.#flags |= CHANGED_WHILE_COMPUTING;
      }
      return false;
    }

    if (newState <= state && !(computed.#flags & ARMED)) {
      return false;
    }

    computed.#flags = computed.#flags & ~(STATE_BITS | ARMED) | Math.max(state, newState);
    return true;
  }

  /**
   * Registers a new sink (a `Computed` or `Watcher` that directly depends on
   * this Signal) in the internal sinks set.
   *
   * If this is the first sink, propagates the sink registration recursively
   * up through `#sources`, building the live dependency chain that enables
   * push-based invalidation.
   *
   * A `Computed` sink is `~checked~` once this Signal is not `~clean~`, as it
   * would be had it been notified: a Signal leaving `~clean~` notifies its
   * sinks once, and a later change of its sources, finding it already stale,
   * notifies nobody. It leaves `~clean~` only when a source changed, or may
   * have, while it had no sinks: `#callback` is not run here. A `Watcher` sink finds it in `getPending`. Whatever the
   * sink, the next change of a source is told, as if this Signal left `~clean~` then (see {@link ARMED}).
   *
   * @param sink - The dependent node to register.
   * @param symbol - Private access symbol; rejects calls from outside the library.
   * @internal
   */
  public addSink(sink: Computed<unknown> | Watcher, symbol: symbol) {
    assertPrivateContext(symbol);
    if (smallSetSize(this.#sinks) === 0 && !(this.#flags & LINKING)) {
      // Without sinks it missed the changes of its sources: a State changed since its last evaluation may have made it
      // stale, ~checked~ already when its last sink left or not, which its sources tell once they are live too
      const state = this.#flags & STATE_BITS;
      const missed = state === CHECKED || state === CLEAN && this.#version !== GLOBAL_STATE.version;
      if (missed) {
        this.#flags = this.#flags & ~STATE_BITS | DIRTY;
      }

      // Watched by its own callback, it is a sink of the sources read until now, then of the next ones as it reads them
      Computed.#keepSourcesRead(this);
      try {
        this.#flags |= LINKING;
        forEachInSmallSet(this.#sources, Computed.#linkSource, this);
      } finally {
        this.#flags &= ~LINKING;
      }
      if (missed) {
        Computed.#settleMissed(this);
      }
    }

    /*
      The sink read the value this Signal had: left ~clean~ on a stale Signal, it would keep that value, never told of the
      next changes, which stop here (a computed read, then written by the code its reader runs before being watched)
    */
    if (Computed.#isNotClean(this) && sink instanceof Computed && !Computed.#isNotClean(sink)) {
      sink.setState(CHECKED, PRIVATE);
    }

    // Stale, it told the sinks it had, if any: the next change reaching it must be told to this one
    if (Computed.#armStale(this)) {
      walk(this.#sources, Computed.#armStale);
    }
    this.#sinks = addToSmallSet(this.#sinks, sink);
  }

  /**
   * Gives a Computed, marked `~dirty~` as it becomes live, the state its sources tell: `~dirty~` when one changed since
   * its last evaluation, or may have though they do not tell (see {@link #refresh}), `~checked~` when one is stale
   * itself, else `~clean~` again.
   *
   * @param computed - The Computed.
   */
  static #settleMissed(computed: Computed): void {
    if (computed.#flags & INCOMPLETE || computed.#version === GLOBAL_STATE.version || findInSmallSet(computed.#sources, Computed.#changedMeanwhile, computed)) {
      return;
    }

    if (findInSmallSet(computed.#sources, Computed.#isNotClean, undefined)) {
      computed.#flags = computed.#flags & ~STATE_BITS | CHECKED;
      return;
    }

    Computed.#settleClean(computed, GLOBAL_STATE.version);
  }

  /**
   * Makes a Computed whose sources did not change `~clean~`, as if just evaluated.
   *
   * @param computed - The Computed.
   * @param version - The value `GLOBAL_STATE.version` had when its sources began to be looked at.
   */
  static #settleClean(computed: Computed, version: number): void {
    computed.#flags &= ~(STATE_BITS | ARMED);
    computed.#version = version;
  }

  /**
   * Removes a sink from the internal sinks set.
   *
   * If the sinks set becomes empty after removal, propagates the removal
   * recursively up through `#sources`, tearing down the live dependency
   * chain and allowing garbage collection of un-watched nodes. A node that is
   * not a sink changes nothing: the chain is torn down once.
   *
   * @param sink - The dependent node to remove.
   * @param symbol - Private access symbol; rejects calls from outside the library.
   * @internal
   */
  public removeSink(sink: Computed | Watcher, symbol: symbol) {
    assertPrivateContext(symbol);
    if (!smallSetHas(this.#sinks, sink)) {
      return;
    }

    this.#sinks = deleteFromSmallSet(this.#sinks, sink);

    if (smallSetSize(this.#sinks) === 0) {
      // Unwatched by its own callback, it leaves the sources read until now, the others once the evaluation is over
      Computed.#keepSourcesRead(this);
      forEachInSmallSet(this.#sources, Computed.#unlinkSource, this);
    }
  }

  /**
   * Executes the `#callback` of a Computed to recompute its value.
   *
   * Implements the "recalculate dirty computed Signal" algorithm:
   * 1. Starts collecting the sources again, in the set of the previous ones as long as they are the same.
   * 2. Sets `computing` to this Signal for automatic dependency tracking, keeping the computation it interrupts.
   * 3. Runs the callback, caching the return value or any thrown exception.
   * 4. Restores the previous `computing` value, and, when this Signal is live, removes it from the sinks of the
   *    previous sources it no longer reads.
   * 5. Runs the "set Signal value" algorithm to detect value changes.
   * 6. Transitions state to `~clean~`.
   * 7. Propagates `~dirty~` to sinks (or attempts `~clean~` if value unchanged),
   *    except after the first evaluation, as no sink observed a previous value.
   *
   * @param computed - The Computed.
   * @see Signal algorithms — "Algorithm: recalculate dirty computed Signal"
   */
  static #computeValue(computed: Computed): void {
    // Evaluated, it is no longer stale: a change reaching it is told as usual
    computed.#flags &= ~(ARMED | INCOMPLETE);
    /*
      The sources are collected again, without unlinking the previous ones first: a source read by both evaluations
      keeps this Signal as a sink, so it is not unwatched and watched again at every evaluation. Nearly always they are
      the same ones, in the same order: the set of the previous ones is kept until a source differs, so that an evaluation
      allocates none. A Signal reading many of them collects them in another Set, which has no places to compare
    */
    const previousSources = computed.#sources;
    const collectsAgain = previousSources instanceof Set || smallSetSize(previousSources) === 0;
    if (collectsAgain) {
      computed.#sources = emptySmallSet(smallSetSize(previousSources));
    }
    // Whether it is a sink of the previous sources, whatever the evaluation does to its own sinks
    const live = smallSetSize(computed.#sinks) !== 0;

    computed.setState(COMPUTING, PRIVATE);
    if (!collectsAgain) {
      computed.#flags |= SAME_SOURCES;
    }
    /*
      N.B. Deliberate: the computation it interrupts is kept in a local and put back by an assignment, never by a call.
      A stack overflow in deeply nested computations would also overflow a call in the `finally`, leaving this Signal
      the active computation for good: every Signal read afterwards, in any later request, would become its source
    */
    const interrupted = GLOBAL_STATE.computing;
    GLOBAL_STATE.computing = computed;

    let outcome: unknown;
    let thrown = false;

    try {
      const callback = computed.#callback;
      outcome = typeof callback === 'function' ? callback.call(computed) : callback.callback.call(computed);
    } catch (err) {
      // This log is not present in the TC39 spec, could be removed in next versions
      if (DEV_CODE && isDevMode()) {
        console.error('Error thrown while computing a Computed signal:', err);
      }
      thrown = true;
      outcome = err;
      // A stack overflow (an `InternalError` in Firefox) may have come before the source being read was recorded: told by
      // the type alone, as any call would overflow again here, another `RangeError` only running the callback more often
      if (err instanceof RangeError || (err as Error | undefined)?.name === 'InternalError') {
        computed.#flags |= INCOMPLETE;
      }
    } finally {
      GLOBAL_STATE.computing = interrupted;
    }

    /*
      Only a live Signal is a sink of its sources: it stops being one of the sources it no longer reads. It is the
      liveness it had before the evaluation that counts: watched by its own callback, it was the sink of none.
      Unwatched by it (an effect disposing itself), it left only the sources read until then: it leaves every previous
      one, the ones it read again after included, a source it left already ignoring it (see `removeSink`). Having read the
      same ones, nearly always, there is none to leave
    */
    const sameSources = Computed.#keepSourcesRead(computed);
    let failed = false;
    let error: unknown;
    if (live && !sameSources) {
      // An `unwatched` callback throwing leaves the evaluation to end: ~computing~ for good, every later read was a cycle
      try {
        forEachSettled(previousSources, smallSetSize(computed.#sinks) ? Computed.#unlinkSourceNotRead : Computed.#unlinkSource, computed);
      } catch (err) {
        failed = true;
        error = err;
      }
    }
    computed.#version = GLOBAL_STATE.version;

    const changed = Computed.#setOutcome(computed, outcome, thrown);
    if (changed) {
      computed.#changedAt = computed.#version;
    }

    if (computed.#flags & CHANGED_WHILE_COMPUTING) {
      /*
        A Computed source made stale by a write of the evaluation, `equals` included (an effect bringing back into its
        limits a State it reads through a Computed), told this Signal, which is computing and keeps its outcome. It is
        brought up to date now: left with the value read before the write, it would not tell this Signal of a State set
        to the rejected value again, equal to the one it holds. One stale all the same (its callback writes a State too)
        tells the next change, as when it became live stale: it would tell none, and this Signal would never run again.
        No longer live (an effect disposing itself), it is told of no change: nothing is evaluated for it
      */
      if (smallSetSize(computed.#sinks)) {
        try {
          forEachSettled(computed.#sources, Computed.#refreshStale, undefined);
        } catch (err) {
          failed = true;
          error = err;
        }
      }
      computed.#flags &= ~CHANGED_WHILE_COMPUTING;
      walk(computed.#sources, Computed.#armStale);
    }

    computed.setState(CLEAN, PRIVATE);

    /*
      Nothing observed a value before the first evaluation: the only sinks are the Computed reading it
      or a Watcher that started watching before reading it, so the outcome is not propagated
    */
    if (!(computed.#flags & EVALUATED)) {
      computed.#flags |= EVALUATED;
    } else if (changed) {
      /*
        Watchers are skipped: they were already notified when this Signal left ~clean~,
        notifying them again from a recalculation would schedule a run with nothing pending
      */
      forEachSettled(computed.#sinks, Computed.#markSinkDirty, undefined);
    } else {
      Computed.#propagateClean(computed);
    }

    // Thrown once the evaluation is over: the value is computed, and read without evaluating again
    if (failed) {
      throw error;
    }
  }

  /**
   * Implements the "set Signal value" algorithm.
   *
   * Compares the value just produced with the one held, using `equals`. If equal, the one held is left untouched;
   * otherwise it is replaced. An exception, thrown by the callback or by `equals` itself, is held in the place of the
   * value, to be rethrown by `get()` until a later evaluation succeeds. `equals` is skipped when an exception is given or
   * held, and when nothing is held yet.
   *
   * @param computed - The Computed.
   * @param outcome - The value the callback returned, or the exception it threw.
   * @param thrown - Whether `outcome` is an exception.
   * @returns `true` when the outcome held changed, which makes the sinks `~dirty~`.
   *
   * @see Signal algorithms — "Set Signal value algorithm"
   */
  static #setOutcome(computed: Computed, outcome: unknown, thrown: boolean): boolean {
    if (!thrown && (computed.#flags & (EVALUATED | FAILED)) === EVALUATED) {
      const callback = computed.#callback;
      try {
        if (typeof callback === 'function' ? Object.is(computed.#outcome, outcome) : callback.equals.call(computed, computed.#outcome, outcome)) {
          return false;
        }
      } catch (err) {
        thrown = true;
        outcome = err;
      }
    }

    computed.#outcome = outcome;
    computed.#flags = thrown ? computed.#flags | FAILED : computed.#flags & ~FAILED;
    return true;
  }

  /**
   * Recursively marks `~checked~` sinks as `~clean~` when all of their
   * immediate sources are already `~clean~`.
   *
   * Called after a recalculation that produced an unchanged value. Propagates the clean signal upward through
   * the graph so that Computed nodes that were only transitively dirty — and
   * whose dependencies have not actually changed — are not needlessly
   * re-evaluated on the next read.
   *
   * @param computed - The Computed `~clean~` again.
   * @see Signal algorithms — "Algorithm: recalculate dirty computed Signal"
   */
  static #propagateClean(computed: Computed): void {
    walk(computed.#sinks, Computed.#cleanSink);
  }

  /**
   * Marks a sink `~checked~` whose immediate sources are all `~clean~` as `~clean~` too (see {@link #propagateClean}). A
   * Watcher is left as it is.
   *
   * N.B. Deliberate: a sink reading many sources, kept in a `Set`, stays `~checked~`. Looked through after the evaluation
   * of each of them, they cost their square; its next read looks at them once (see {@link #refresh}), the Watchers it
   * told finding it in `getPending`. One being read already is left to that read (see {@link CHECKING}).
   *
   * @param sink - The sink.
   * @returns Its own sinks, to look at next (see `walk`), `undefined` when it did not become `~clean~`.
   */
  static #cleanSink(sink: Computed<unknown> | Watcher): SmallSet<Computed<unknown> | Watcher> | undefined {
    if (sink instanceof Computed && (sink.#flags & (STATE_BITS | CHECKING)) === CHECKED && !(sink.#sources instanceof Set) && !findInSmallSet(sink.#sources, Computed.#isNotClean, undefined)) {
      Computed.#settleClean(sink, GLOBAL_STATE.version);
      return sink.#sinks;
    }

    return undefined;
  }

  /**
   * Tells whether a source is a Computed not `~clean~`.
   *
   * @param source - The source.
   * @returns `true` when it is.
   */
  static #isNotClean(source: State<unknown> | Computed<unknown>): boolean {
    return source instanceof Computed && (source.#flags & STATE_BITS) !== CLEAN;
  }

  /**
   * Tells whether a source changed value since the last evaluation of a Computed, as far as it was evaluated itself.
   *
   * @param source - The source.
   * @param computed - The Computed.
   * @returns `true` when it did.
   */
  static #changedMeanwhile(source: State<unknown> | Computed<unknown>, computed: Computed<any>): boolean {
    return source instanceof Computed ? source.#changedAt > computed.#version : source.changedSince(computed.#version, PRIVATE);
  }

  /**
   * Tells whether a source is a Computed `~dirty~` or `~checked~` (see {@link #armStale}).
   *
   * @param source - The source.
   * @returns `true` when it is.
   */
  static #isStale(source: State<unknown> | Computed<unknown>): boolean {
    if (!(source instanceof Computed)) {
      return false;
    }

    const state = source.#flags & STATE_BITS;
    return state === DIRTY || state === CHECKED;
  }

  /**
   * Tells a sink that a source it reads may have changed: a Computed becomes `~checked~`, a Watcher is notified.
   *
   * @param sink - The sink.
   * @returns The sinks to tell next (see `walk`), `undefined` when none is to be.
   */
  static #tellSink(sink: Computed<unknown> | Watcher): SmallSet<Computed<unknown> | Watcher> | undefined {
    if (sink instanceof Computed) {
      return Computed.#markStale(sink, CHECKED) ? sink.#sinks : undefined;
    }

    sink.notify(PRIVATE);
    return undefined;
  }

  /**
   * Marks a Computed sink `~dirty~`, after a recalculation produced another value; a Watcher was already notified.
   *
   * @param sink - The sink.
   */
  static #markSinkDirty(sink: Computed<unknown> | Watcher): void {
    if (sink instanceof Computed) {
      sink.setState(DIRTY, PRIVATE);
    }
  }

  /**
   * Brings a stale Computed up to date (see {@link #computeValue}). One being brought up to date already is in a cycle.
   *
   * @param source - The source; a State is never stale.
   */
  static #refreshStale(source: State<unknown> | Computed<unknown>): void {
    if (Computed.#isStale(source) && !((source as Computed).#flags & CHECKING)) {
      Computed.#refresh(source as Computed);
    }
  }

  /**
   * Makes a stale Computed tell its sinks of the next change reaching it (see {@link ARMED}). The stale ones below it must
   * tell theirs too, or the change would stop at one of them: below one ~clean~ or armed already they all do.
   *
   * @param source - The Computed; a State tells every change.
   * @returns The sources to arm next (see `walk`), `undefined` when none is to be.
   */
  static #armStale(source: State<unknown> | Computed<unknown>): SmallSet<State<unknown> | Computed<unknown>> | undefined {
    if (Computed.#isStale(source) && !((source as Computed).#flags & ARMED)) {
      (source as Computed).#flags |= ARMED;
      return (source as Computed).#sources;
    }

    return undefined;
  }

  /**
   * Makes a Computed becoming live a sink of one of its sources (see `addSink`).
   *
   * @template Value - The type of the value of the Computed.
   * @param source - The source.
   * @param computed - The Computed.
   */
  static #linkSource<Value>(source: State<unknown> | Computed<unknown>, computed: Computed<Value>): void {
    source.addSink(computed, PRIVATE);
  }

  /**
   * Removes a Computed no longer live from the sinks of one of its sources (see `removeSink`).
   *
   * @template Value - The type of the value of the Computed.
   * @param source - The source.
   * @param computed - The Computed.
   */
  static #unlinkSource<Value>(source: State<unknown> | Computed<unknown>, computed: Computed<Value>): void {
    source.removeSink(computed, PRIVATE);
  }

  /**
   * Removes a live Computed from the sinks of a source of its previous evaluation it no longer reads (see
   * `#computeValue`).
   *
   * @template Value - The type of the value of the Computed.
   * @param source - The source of the previous evaluation.
   * @param computed - The Computed.
   */
  static #unlinkSourceNotRead<Value>(source: State<unknown> | Computed<unknown>, computed: Computed<Value>): void {
    if (!smallSetHas(computed.#sources, source)) {
      source.removeSink(computed, PRIVATE);
    }
  }
}

/**
 * Tells whether a Computed may start computing, or become `~clean~`, from a state: it computes only when it is not
 * `~clean~`, and a `~dirty~` one is not `~clean~` before it does. A `~checked~` one computes too, which the proposal does
 * not have: the stale source it waits for is computing and reads it back, a cycle its callback finds, once.
 *
 * N.B. Deliberate: a function of the module, not a private method, which a bundler keeps with its class: a build for
 * production leaves it out with the check calling it.
 *
 * @param from - The state the Computed has.
 * @param to - The state asked for.
 * @returns `true` when it may.
 * @see Signal algorithms — "Signal.Computed State machine"
 */
function isValidTransition(from: number, to: typeof CLEAN | typeof COMPUTING): boolean {
  return to === COMPUTING ? from !== CLEAN : from !== DIRTY;
}
