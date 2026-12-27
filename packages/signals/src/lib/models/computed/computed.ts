/* eslint-disable @typescript-eslint/no-explicit-any */
import { addToSmallSet, deleteFromSmallSet, emptySmallSet, findInSmallSet, forEachInSmallSet, smallSetHas, smallSetSize, smallSetToArray, type SmallSet } from '@xaendar/common';
import { ComputedState } from '../../types/computed-state.type';
import { SignalEqual } from '../../types/signal-equal.type';
import { SignalOptions } from '../../types/signal-options.type';
import { DEV_CODE, isDevMode } from '../../utils/dev-mode/dev-mode';
import { forEachSettled } from '../../utils/for-each-settled/for-each-settled';
import { GLOBAL_STATE } from '../../utils/globals/globals';
import { PRIVATE, assertPrivateContext } from '../../utils/private-symbol/private-symbol';
import { State } from '../state/state';
import { Watcher } from '../watcher/watcher';

/**
 * A read-only Signal whose value is derived lazily from other Signals.
 *
 * The value is recomputed only when explicitly read and only if one or more
 * of its (recursive) dependencies have changed since the last evaluation.
 * The result is cached and reused until the Signal becomes stale again.
 *
 * @template T The type of the computed value.
 *
 * @see Signal algorithms — "The Signal.Computed class"
 */
export class Computed<T = any> {
  /**
   * The Computed marked `~dirty~` when they became live, a source having changed while they were not: they told no sink
   * yet, so that the first change reaching them while they are still stale does (see `addSink`), as it does for a
   * Computed leaving `~clean~`.
   *
   * N.B. Deliberate, to save memory: a set of the few Computed in this case, which a Watcher starts watching after they
   * went stale, instead of a flag in every Computed. Do not add a field for it.
   */
  static readonly #unnotified = new WeakSet<Computed>();
  /**
   * The number of Computed added to {@link #unnotified} and not taken out yet, so that an evaluation looks the set up
   * only while it may hold one.
   */
  static #unnotifiedCount = 0;
  /**
   * The Computed told of a change while they were computing, which they could not take: a source left stale by it
   * would tell no sink of its next changes (see `#computeValue`).
   *
   * N.B. Deliberate, to save memory, as {@link #unnotified}: a set of the few Computed in this case. Do not add a field.
   */
  static readonly #changedWhileComputing = new WeakSet<Computed>();
  /**
   * The number of Computed added to {@link #changedWhileComputing} and not taken out yet.
   */
  static #changedWhileComputingCount = 0;
  /**
   * The current value of the signal.
   *
   * Uninitialised (`!`) until the first evaluation. After that, holds the
   * return value of the last evaluation of `#callback` that didn't throw.
   *
   * @internalSlot
   * @see Signal algorithms — "Signal.Computed internal slots"
   */
  #value!: T;
  /**
   * Flag to prevent an emit to the sinks of the signal
   * during the first evaluation
   *
   * @internalSlot
   */
  #hasValue: boolean;
  /**
   * Whether the last evaluation threw, either in `#callback` or in `#equals`.
   * Kept apart from `#error` because anything can be thrown, `undefined` included.
   *
   * @internalSlot
   */
  #hasError: boolean;
  /**
   * The exception thrown by the last evaluation, meaningful only while
   * `#hasError` is `true`.
   *
   * @internalSlot
   */
  #error: unknown;
  /**
   * The current evaluation state of this Signal.
   *
   * - `~dirty~`     — value is known to be stale or has never been evaluated.
   * - `~checked~`   — an indirect source changed; may or may not be stale.
   * - `~computing~` — `#callback` is currently executing; guards against cycles.
   * - `~clean~`     — cached value is up-to-date.
   *
   * @internalSlot
   * @see Signal algorithms — "Signal.Computed State machine"
   */
  #state: ComputedState;
  /**
   * The ordered set of Signals read during the last evaluation of
   * `#callback`. Cleared and rebuilt on every re-evaluation so that
   * conditional branches that are no longer taken stop being tracked.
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
   * The equality function used to determine whether a newly computed value
   * is meaningfully different from the previously cached one.
   *
   * Called as `equals.call(computed, oldValue, newValue)`. Returns `true` if
   * the values are considered equal, in which case no downstream propagation
   * occurs. Defaults to `Object.is` when not provided via options.
   *
   * If this function throws, the exception is cached as the Signal's value
   * and the outcome is treated as `~dirty~`.
   *
   * @internalSlot
   * @see Signal algorithms — "Signal.Computed internal slots"
   * @see Algorithm — "Set Signal value"
   */
  #equals: SignalEqual<T>;
  /**
   * The pure function that produces this Signal's value. Evaluated lazily
   * whenever the Signal is read while in a `~dirty~` or `~checked~` state.
   *
   * Called with `this` bound to the `Computed` instance itself so that
   * internal methods (e.g. `addSource`) are accessible if needed.
   * Any exception thrown by this function is caught, cached and rethrown by `get()`.
   *
   * @internalSlot
   * @see Signal algorithms — "Signal.Computed internal slots"
   */
  #callback: (this: Computed<T>) => T;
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
    this.#callback = cb;
    this.#equals = options?.equals ?? Object.is;
    this.#sources = emptySmallSet();
    this.#sinks = emptySmallSet();
    this.#state = 'dirty';
    this.#hasValue = false;
    this.#hasError = false;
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
   * If the state is `~dirty~` or `~checked~`, walks the source graph
   * depth-first to find and recalculate the deepest stale `Computed` first,
   * then re-checks upward until this Signal is `~clean~`.
   *
   * @returns The current computed value.
   * @throws The exception thrown by the last evaluation, either by `#callback` or by `#equals`.
   * @throws If `frozen` is `true`.
   * @throws If the Signal is in the `~computing~` state (cyclic dependency).
   *
   * @see Signal algorithms — "Method: Signal.Computed.prototype.get"
   */
  public get(): T {
    if (GLOBAL_STATE.frozen) {
      throw new Error('Cannot get value of a Computed signal while the global state is frozen');
    }

    if (this.#state === 'computing') {
      throw new Error('Circular dependency detected while computing a Computed signal');
    }

    this.#refresh();

    /*
      Recorded once the value is up to date: when an outer live Computed reads this one for the first time, this one
      becomes live with a fresh value, and its evaluation does not propagate to the outer one while it is computing
    */
    GLOBAL_STATE.computing?.addSource(this, PRIVATE);

    if (this.#hasError) {
      throw this.#error;
    }

    return this.#value;
  }

  /**
   * Brings the cached value up to date, evaluating `#callback` when it is stale (see {@link get}).
   */
  #refresh(): void {
    if (smallSetSize(this.#sinks) === 0) {
      /*
        Without sinks it is not told about the changes of its sources, so it looks at them once a State changed since
        its last evaluation (the global version is another), in the order it read them, and is evaluated again when one
        changed: it becomes ~dirty~ first, which has no sinks to notify, so that it enters ~computing~ and a read of
        itself is a cycle. One that threw is evaluated again at any change: a source it was reading then may be missing
        from its sources, as the one closing a cycle. Evaluated at every read, a Computed read through several others (diamonds) ran once per path,
        exponentially, at the first read of a graph
      */
      const { version } = GLOBAL_STATE;
      if (!this.#hasValue || this.#state !== 'clean' || this.#version !== version && (this.#hasError || findInSmallSet(this.#sources, Computed.#hasChanged, this))) {
        this.setState('dirty', PRIVATE);
        this.#computeValue();
      } else {
        this.#version = version;
      }
    } else if (this.#state === 'dirty' || this.#state === 'checked') {
      while (this.#state === 'dirty' || this.#state === 'checked') {
        const deepest = this.#findDeepestStale();
        deepest.#computeValue();
      }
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
   * Returns the current evaluation state of this Signal.
   *
   * @param symbol - Private access symbol; rejects calls from outside the library.
   * @internal
   * @see Signal algorithms — "Signal.Computed State machine"
   */
  public getState(symbol: symbol): ComputedState {
    assertPrivateContext(symbol);
    return this.#state;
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

    // Marked stale when it became live, it told no sink yet: the first change reaching it does (see `addSink`)
    const notifies = (newState === 'dirty' || newState === 'checked') && Computed.#takeUnnotified(this);

    /*
      The state changes before the sinks are told: a Watcher whose notify throws does not keep this Signal, nor the next
      sinks, from the change, its exception thrown once every sink is told
    */
    // ~dirty~ and told now, it stays ~dirty~
    const changed = !(notifies && this.#state === 'dirty') && this.#changeState(newState);
    if (changed || notifies) {
      forEachSettled(this.#sinks, Computed.#markSinkChecked, undefined);
    }
  }

  /**
   * Moves this Signal to a new evaluation state, when the transition is allowed (see {@link setState}).
   *
   * @param newState - The target state.
   * @returns `true` when this Signal became `~dirty~` or `~checked~`, and its sinks are to be told.
   */
  #changeState(newState: ComputedState): boolean {
    if (this.#state === newState) {
      return false;
    }

    // A source changed while this Signal computes: its run is not done again, but the source must tell the next change
    if (this.#state === 'computing' && newState === 'checked' && !Computed.#changedWhileComputing.has(this)) {
      Computed.#changedWhileComputing.add(this);
      Computed.#changedWhileComputingCount++;
      return false;
    }

    /*
      Ordinary, so passed over silently: a ~dirty~ Signal stays ~dirty~ when another source changes, and a ~computing~
      one evaluates again only once its run is done, a source written by the run itself telling the next change
    */
    if (this.#state === 'dirty' && newState === 'checked' || this.#state === 'computing' && newState !== 'clean') {
      return false;
    }

    if (DEV_CODE && !isValidTransition(this.#state, newState)) {
      if (isDevMode()) {
        console.warn(`Invalid state transition from ${this.#state} to ${newState} in Computed Signal`);
        console.warn(new Error().stack)
      }
      return false;
    }

    this.#state = newState;
    return newState === 'dirty' || newState === 'checked';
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
   * have, while it had no sinks: `#callback` is not run here. A `Watcher` sink finds it in `getPending`, and is notified
   * by the next change of a source, as if this Signal left `~clean~` then (see
   * {@link #unnotified}).
   *
   * @param sink - The dependent node to register.
   * @param symbol - Private access symbol; rejects calls from outside the library.
   * @internal
   */
  public addSink(sink: Computed<unknown> | Watcher, symbol: symbol) {
    assertPrivateContext(symbol);
    if (smallSetSize(this.#sinks) === 0) {
      // Without sinks it missed the changes of its sources: a State changed since its last evaluation may have made it
      // stale, which its sources tell once they are live too
      const missed = this.#state === 'clean' && this.#version !== GLOBAL_STATE.version;
      if (missed) {
        this.#state = 'dirty';
        Computed.#unnotified.add(this);
        Computed.#unnotifiedCount++;
      }

      forEachInSmallSet(this.#sources, Computed.#linkSource, this);
      if (missed) {
        this.#settleMissed();
      }
    }

    /*
      The sink read the value this Signal had: left ~clean~ on a stale Signal, it would keep that value, never told of the
      next changes, which stop here (a computed read, then written by the code its reader runs before being watched)
    */
    if (this.#state !== 'clean' && sink instanceof Computed && sink.#state === 'clean') {
      sink.setState('checked', PRIVATE);
    }

    this.#sinks = addToSmallSet(this.#sinks, sink);
  }

  /**
   * Gives this Signal, marked `~dirty~` as it becomes live, the state its sources tell: `~dirty~` when one changed since
   * its last evaluation or when that one threw (see {@link #refresh}), `~checked~` when one is stale itself, else `~clean~` again.
   */
  #settleMissed(): void {
    if (this.#hasError || findInSmallSet(this.#sources, Computed.#changedMeanwhile, this)) {
      return;
    }

    if (findInSmallSet(this.#sources, Computed.#isNotClean, undefined)) {
      this.#state = 'checked';
      return;
    }

    Computed.#takeUnnotified(this);
    this.#state = 'clean';
    this.#version = GLOBAL_STATE.version;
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
      forEachInSmallSet(this.#sources, Computed.#unlinkSource, this);
    }
  }

  /**
   * Recursively walks the source graph depth-first to find the deepest,
   * left-most `Computed` node that is in a `~dirty~` or `~checked~` state.
   *
   * This ensures that recalculation always starts from the bottom of the
   * dependency graph, so every node sees already-updated dependencies —
   * the core of glitch-free evaluation.
   *
   * Cuts off the search when hitting a `~clean~` `Computed` source, since
   * its subtree is guaranteed to be up-to-date, and stops at a `~dirty~` one,
   * evaluated itself: it reads again only the sources it still needs.
   *
   * @returns The deepest stale `Computed` found, or `node` itself if none of
   *   its sources are stale.
   */
  #findDeepestStale(): Computed {
    /*
      ~dirty~, a source it read changed value: it is evaluated itself, as the reference polyfill does, reading again only
      the sources it still needs. Its other stale sources evaluated first ran even when the change made them unread (a
      guard excluding them), with a state their callback may not expect
    */
    if (this.#state === 'dirty') {
      return this;
    }

    const unclearNode = findInSmallSet(this.#sources, Computed.#isStale, undefined) as Computed | undefined;
    return unclearNode ? unclearNode.#findDeepestStale() : this;
  }

  /**
   * Executes `#callback` to recompute this Signal's value.
   *
   * Implements the "recalculate dirty computed Signal" algorithm:
   * 1. Starts collecting the sources again, keeping the previous ones aside.
   * 2. Sets `computing` to this Signal for automatic dependency tracking, keeping the computation it interrupts.
   * 3. Runs the callback, caching the return value or any thrown exception.
   * 4. Restores the previous `computing` value, and, when this Signal is live, removes it from the sinks of the
   *    previous sources it no longer reads.
   * 5. Runs the "set Signal value" algorithm to detect value changes.
   * 6. Transitions state to `~clean~`.
   * 7. Propagates `~dirty~` to sinks (or attempts `~clean~` if value unchanged),
   *    except after the first evaluation, as no sink observed a previous value.
   *
   * @see Signal algorithms — "Algorithm: recalculate dirty computed Signal"
   */
  #computeValue(): void {
    /*
      The sources are collected again, without unlinking the previous ones first: a source read by both evaluations
      keeps this Signal as a sink, so it is not unwatched and watched again at every evaluation. The evaluation is
      expected to read as many sources as the previous one, so that a Signal reading many of them starts with a Set
    */
    // Evaluated, it is no longer stale: a change reaching it is told as usual
    Computed.#takeUnnotified(this);
    const previousSources = this.#sources;
    this.#sources = emptySmallSet(smallSetSize(previousSources));
    // Whether it is a sink of the previous sources, whatever the evaluation does to its own sinks
    const live = smallSetSize(this.#sinks) !== 0;

    this.setState('computing', PRIVATE);
    /*
      N.B. Deliberate: the computation it interrupts is kept in a local and put back by an assignment, never by a call.
      A stack overflow in deeply nested computations would also overflow a call in the `finally`, leaving this Signal
      the active computation for good: every Signal read afterwards, in any later request, would become its source
    */
    const interrupted = GLOBAL_STATE.computing;
    GLOBAL_STATE.computing = this;

    let newValue!: T;
    let error: unknown;
    let thrown = false;

    try {
      newValue = this.#callback.call(this);
    } catch (err) {
      // This log is not present in the TC39 spec, could be removed in next versions
      if (DEV_CODE && isDevMode()) {
        console.error('Error thrown while computing a Computed signal:', err);
      }
      thrown = true;
      error = err;
    } finally {
      GLOBAL_STATE.computing = interrupted;
    }

    /*
      Only a live Signal is a sink of its sources: it stops being one of the sources it no longer reads. It is the
      liveness it had before the evaluation that counts: watched by its own callback, it was the sink of none.
      Unwatched by it (an effect disposing itself), it left only the sources read until then: it leaves every previous
      one, the ones it read again after included, a source it left already ignoring it (see `removeSink`)
    */
    let unlinkFailed = false;
    let unlinkError: unknown;
    if (live) {
      // An `unwatched` callback throwing leaves the evaluation to end: ~computing~ for good, every later read was a cycle
      try {
        forEachSettled(previousSources, smallSetSize(this.#sinks) ? Computed.#unlinkSourceNotRead : Computed.#unlinkSource, this);
      } catch (err) {
        unlinkFailed = true;
        unlinkError = err;
      }
    }
    this.#version = GLOBAL_STATE.version;
    if (Computed.#changedWhileComputingCount && Computed.#changedWhileComputing.delete(this)) {
      Computed.#changedWhileComputingCount--;
      /*
        A Computed source made stale by a write of the evaluation (an effect writing a State it reads through a Computed)
        told this Signal, which was computing and kept its outcome: stale, it would tell no sink of the next changes, and
        this Signal would never run again. It tells the next one, as when it became live stale
      */
      forEachInSmallSet(this.#sources, Computed.#rearmStale, undefined);
    }

    const outcome = thrown ? this.#setError(error) : this.#setValue(newValue);
    if (outcome === 'dirty') {
      this.#changedAt = this.#version;
    }

    this.setState('clean', PRIVATE);

    /*
      Nothing observed a value before the first evaluation: the only sinks are the Computed reading it
      or a Watcher that started watching before reading it, so the outcome is not propagated
    */
    if (!this.#hasValue) {
      this.#hasValue = true;
    } else if (outcome === 'dirty') {
      /*
        Watchers are skipped: they were already notified when this Signal left ~clean~,
        notifying them again from a recalculation would schedule a run with nothing pending
      */
      forEachSettled(this.#sinks, Computed.#markSinkDirty, undefined);
    } else {
      this.#propagateClean();
    }

    // Thrown once the evaluation is over: the value is computed, and read without evaluating again
    if (unlinkFailed) {
      throw unlinkError;
    }
  }

  /**
   * Implements the "set Signal value" algorithm.
   *
   * Compares the new value against the cached one using `#equals`. If equal,
   * returns `~clean~` and leaves `#value` untouched. Otherwise updates
   * `#value` and returns `~dirty~`.
   *
   * `#equals` is skipped when no value is cached yet, or an exception is. If `#equals`
   * itself throws, its exception is cached instead (see `#setError`).
   *
   * @param newValue - The value produced by `#callback`.
   * @returns `~clean~` if the value is unchanged, `~dirty~` otherwise.
   *
   * @see Signal algorithms — "Set Signal value algorithm"
   */
  #setValue(newValue: T): 'clean' | 'dirty' {
    try {
      if (this.#hasValue && !this.#hasError && this.#equals.call(this, this.#value, newValue)) {
        return 'clean';
      }
    } catch (err) {
      return this.#setError(err);
    }

    this.#value = newValue;
    this.#hasError = false;
    this.#error = undefined;
    return 'dirty';
  }

  /**
   * Caches an exception thrown by `#callback` or by `#equals`, to be rethrown
   * by `get()` until a later evaluation succeeds. The outcome is always
   * `~dirty~`, without calling `#equals`.
   *
   * @param error - The exception to cache.
   * @returns `~dirty~`.
   */
  #setError(error: unknown): 'dirty' {
    this.#hasError = true;
    this.#error = error;
    return 'dirty';
  }

  /**
   * Recursively marks `~checked~` sinks as `~clean~` when all of their
   * immediate sources are already `~clean~`.
   *
   * Called after a recalculation that produced an unchanged value (`~clean~`
   * outcome from `#setValue`). Propagates the clean signal upward through
   * the graph so that Computed nodes that were only transitively dirty — and
   * whose dependencies have not actually changed — are not needlessly
   * re-evaluated on the next read.
   *
   * @see Signal algorithms — "Algorithm: recalculate dirty computed Signal"
   */
  #propagateClean(): void {
    forEachInSmallSet(this.#sinks, Computed.#cleanSink, undefined);
  }

  /**
   * Marks a sink `~checked~` whose immediate sources are all `~clean~` as `~clean~` too, then its own sinks (see
   * {@link #propagateClean}). A Watcher is left as it is.
   *
   * @param sink - The sink.
   */
  static #cleanSink(sink: Computed<unknown> | Watcher): void {
    if (sink instanceof Computed && sink.#state === 'checked' && !findInSmallSet(sink.#sources, Computed.#isNotClean, undefined)) {
      Computed.#takeUnnotified(sink);
      sink.#state = 'clean';
      sink.#propagateClean();
    }
  }

  /**
   * Tells whether a source is a Computed not `~clean~`.
   *
   * @param source - The source.
   * @returns `true` when it is.
   */
  static #isNotClean(source: State<unknown> | Computed<unknown>): boolean {
    return source instanceof Computed && source.#state !== 'clean';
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
   * Tells whether a source changed value since the last evaluation of a Computed without sinks, bringing a Computed
   * source up to date first. One computing reads the Computed right now: its evaluation finds the cycle.
   *
   * @param source - The source.
   * @param computed - The Computed.
   * @returns `true` when it did.
   */
  static #hasChanged(source: State<unknown> | Computed<unknown>, computed: Computed<any>): boolean {
    if (source instanceof Computed) {
      if (source.#state === 'computing') {
        return true;
      }

      source.#refresh();
    }

    return Computed.#changedMeanwhile(source, computed);
  }

  /**
   * Tells whether a source is a Computed `~dirty~` or `~checked~` (see {@link #findDeepestStale}).
   *
   * @param source - The source.
   * @returns `true` when it is.
   */
  static #isStale(source: State<unknown> | Computed<unknown>): boolean {
    return source instanceof Computed && (source.#state === 'dirty' || source.#state === 'checked');
  }

  /**
   * Tells a sink that a source it reads changed or may have changed: a Computed becomes `~checked~`, a Watcher is
   * notified (see `setState`).
   *
   * @param sink - The sink.
   */
  static #markSinkChecked(sink: Computed<unknown> | Watcher): void {
    sink instanceof Computed ? sink.setState('checked', PRIVATE) : sink.notify(PRIVATE);
  }

  /**
   * Marks a Computed sink `~dirty~`, after a recalculation produced another value; a Watcher was already notified.
   *
   * @param sink - The sink.
   */
  static #markSinkDirty(sink: Computed<unknown> | Watcher): void {
    if (sink instanceof Computed) {
      sink.setState('dirty', PRIVATE);
    }
  }

  /**
   * Puts a Computed source left stale in {@link #unnotified}, so that the next change reaching it tells its sinks.
   *
   * @param source - The source.
   */
  static #rearmStale(source: State<unknown> | Computed<unknown>): void {
    if (Computed.#isStale(source) && !Computed.#unnotified.has(source as Computed)) {
      Computed.#unnotified.add(source as Computed);
      Computed.#unnotifiedCount++;
    }
  }

  /**
   * Takes a Computed out of {@link #unnotified}.
   *
   * @param computed - The Computed.
   * @returns `true` when it was there: it told no sink yet.
   */
  static #takeUnnotified(computed: Computed): boolean {
    if (!Computed.#unnotifiedCount || !Computed.#unnotified.delete(computed)) {
      return false;
    }

    Computed.#unnotifiedCount--;
    return true;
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
 * Tells whether a Computed may go from a state to another one. A `~checked~` one computes too, which the proposal does not
 * have: the stale source it waits for is computing and reads it back, a cycle its callback finds, once.
 *
 * N.B. Deliberate: a function of the module, not a private method, which a bundler keeps with its class: a build for
 * production leaves it out with the check calling it.
 *
 * @param from - The state the Computed has.
 * @param to - Another state.
 * @returns `true` when it may.
 * @see Signal algorithms — "Signal.Computed State machine"
 */
function isValidTransition(from: ComputedState, to: ComputedState): boolean {
  switch (from) {
    case 'checked':
      return to !== 'checked';
    case 'clean':
      return to === 'checked' || to === 'dirty';
    case 'dirty':
      return to === 'computing';
    case 'computing':
      return to === 'clean';
  }
}
