import type { NoArgsVoidFunction } from '@xaendar/types';
import type { EffectOptions } from '../../signals/types/effect-options.type';
import type { EffectCallback } from '../../types/effect-callback.type';
import type { Effect } from '../../types/effect.type';
import { DEV_MODE } from '../../utils/dev-mode/dev-mode.util';
import { DEVTOOLS } from '../../utils/devtools-hook/devtools-hook.util';
import { createEffectWatcher, effectOrder, nextEffectOrder } from '../../utils/effect-queue/effect-queue.util';
import { isTemplateEffect } from '../../utils/effect-source/effect-source.util';
import { checkNestedEffects, recordNestedEffect } from '../../utils/nested-effects/nested-effects.util';
import { rethrowLater } from '../../utils/rethrow-later/rethrow-later.util';

/**
 * The class of the effects, defined by the first effect created (see {@link defineEffectClass}).
 */
let EffectClass: ReturnType<typeof defineEffectClass> | undefined;

/**
 * The effects whose run is not over, each one created or run in the run of the previous one: `resume` reads none of them,
 * which would be a cycle. Only the first {@link running} ones count.
 *
 * N.B. Deliberate, for speed: the list never shrinks, as emptying an array makes the next effect to run allocate its memory
 * again. Do not set its `length`.
 */
const RUNNING: (Effect | undefined)[] = [];

/**
 * How many effects are in {@link RUNNING}.
 */
let running = 0;

/**
 * How many runs of effects started so far: reading an effect, it tells whether its callback ran (see {@link runIfChanged}).
 */
let runs = 0;

/**
 * Creates an effect, running its callback a first time, synchronously. An effect is a side effect re-run whenever a
 * signal it read changes, built only on the public API of the signals: it is the `Signal.Computed` its callback runs in,
 * watched by a `Signal.subtle.Watcher` of its own, and allocates no closure.
 *
 * @template First - The type of the first argument of the callback.
 * @template Second - The type of the second argument of the callback.
 * @template Third - The type of the third argument of the callback.
 * @param callback - The callback, called with the three arguments. Any signal read inside it is tracked as a dependency.
 * @param options - The hooks called around each run and on disposal.
 * @param first - The first argument of the callback.
 * @param second - The second argument of the callback.
 * @param third - The third argument of the callback.
 * @returns The effect.
 * @throws The exception thrown by the first run: the effect is torn down, its `onCleanup` not called.
 */
export function createEffect<First, Second, Third>(callback: EffectCallback<First, Second, Third>, options?: EffectOptions, first?: First, second?: Second, third?: Third): Effect {
  EffectClass ??= defineEffectClass();
  const effect = new EffectClass(callback, options, first, second, third);
  effect.start();
  return effect;
}

/**
 * Runs the callback of a binding of a template, synchronously, in the computed signal of an effect, which tracks the
 * signals it reads: when it reads at least one, the computed becomes the effect of the binding, watched, so that it runs
 * again whenever one of them changes. When it reads none, nothing is kept: the binding has no reason to run again but
 * the variables of the template it reads, which are not signals (see `refresh` of the scopes of `@xaendar/core`).
 *
 * The run is the first one of a binding, or the one its scope asks for when a variable it reads changes: each run decides
 * again, since the signals a binding reads can change from one run to the next. The binding keeps the creation number of
 * its first run, given what the previous one returned: with a new one, a block run again would come after the bindings of
 * the content it keeps, which would run with a state it rules out before it removes them.
 *
 * The run is never a dependency of a computation running around it, as an effect rendering a template: a template
 * renders untracked, so the run is untracked only when one is running, and no closure is created otherwise.
 *
 * N.B. Deliberate, to save memory: a binding reading no signal, the bindings reading only the variables of a template
 * (the item of a `@for`, a `@let`, the parameters of a template), keeps neither the computed signal nor a watcher,
 * only its creation number in the place of the effect, and the watcher of the other ones is created only once the run has
 * read a signal. Do not create the watcher before the run, nor keep the computed of a binding reading no signal.
 *
 * @template First - The type of the first argument of the callback.
 * @template Second - The type of the second argument of the callback.
 * @template Third - The type of the third argument of the callback.
 * @param callback - The callback of the binding, called with the three arguments.
 * @param first - The first argument of the callback.
 * @param second - The second argument of the callback.
 * @param third - The third argument of the callback.
 * @param previous - What the previous run of the binding returned, its effect not disposed yet: omitted for the first run.
 * @returns The effect of the binding, its creation number when the run read no signal.
 * @throws The exception thrown by the run: nothing is watched.
 */
export function _runBinding<First, Second, Third>(callback: EffectCallback<First, Second, Third>, first: First, second?: Second, third?: Third, previous?: Effect | number): Effect | number {
  EffectClass ??= defineEffectClass();
  const effect = new EffectClass(callback, undefined, first, second, third);
  // Taken before the run: the effects it creates, the bindings of the content of a block, come after it
  const order = typeof previous === 'number' ? previous : previous?.order ?? nextEffectOrder();
  const watched = Signal.subtle.currentComputed() ? Signal.subtle.untrack(() => effect.track(order)) : effect.track(order);
  return watched ? effect : order;
}

/**
 * Defines the class of the effects, a subclass of `Signal.Computed`, once.
 *
 * It extends `Signal.Computed` so that the computation, which the computed signal calls with itself as `this`, finds the
 * effect without a closure, and the data of the effect lives in the fields the class declares, allocated with the
 * instance, instead of properties added to a computed signal afterwards. The computation and the `notify` of the watcher
 * are functions declared once, at module level (see {@link computeEffect} and `queueWatcher`).
 *
 * The class is defined by the first effect instead of at module level, since `Signal` is installed by `loadSignals()`:
 * the modules of the package do not need it until they create a signal.
 *
 * N.B. The three generics and the three arguments (`_first`, `_second`, `_third`) exist only for the bindings of the
 * templates of `@xaendar/core` (see `_bindSite`), and are deliberate: do not replace them with a closure, a rest parameter or an object
 * of arguments. The bindings are tens of thousands in a large template, and each one passes its data (the node, the
 * expression, the name...) to a callback declared once at module level, instead of capturing it in an arrow created per
 * binding. The bindings of a template pass their scope, their target and their binding, a constant of the module
 * (`_setExpressionClass(context, element, binding)`), the host bindings their owner, element and binding
 * (`applyProperty(owner, element, binding)`), and the public `effect()` none, leaving them `undefined`. Three fixed fields give every instance the same shape and cost 8 bytes each when unused, while a
 * closure costs ~60 bytes plus its context, and `...args` or `{ node, textFn }` an array or an object per effect.
 *
 * @returns The class.
 */
function defineEffectClass() {
  return class EffectNode<First, Second, Third> extends Signal.Computed<void> implements Effect {
    /**
     * The callback the effect runs.
     */
    private readonly _callback: EffectCallback<First, Second, Third>;
    /**
     * The hooks of the effect, `undefined` when it has none.
     */
    private readonly _options: EffectOptions | undefined;
    /**
     * The first argument of the callback.
     */
    private readonly _first: First;
    /**
     * The second argument of the callback.
     */
    private readonly _second: Second;
    /**
     * The third argument of the callback.
     */
    private readonly _third: Third;
    /**
     * The watcher of the effect: notified when a signal the last run read changes, it queues itself. `undefined` until
     * the effect is watched (see {@link start} and {@link track}), and again once it is disposed.
     */
    private _watcher: Signal.subtle.Watcher | undefined;

    /**
     * The creation number of the effect (see `Effect`).
     */
    public get order(): number {
      return effectOrder(this._watcher!);
    }

    /**
     * Creates the effect, without running it.
     *
     * @param callback - The callback.
     * @param options - The hooks.
     * @param first - The first argument of the callback.
     * @param second - The second argument of the callback.
     * @param third - The third argument of the callback.
     */
    constructor(callback: EffectCallback<First, Second, Third>, options?: EffectOptions, first?: First, second?: Second, third?: Third) {
      super(computeEffect as () => void);
      this._callback = callback;
      this._options = options;
      this._first = first as First;
      this._second = second as Second;
      this._third = third as Third;
    }

    /**
     * Watches the effect, then runs it a first time, synchronously, so that it runs again whenever a signal it read
     * changes, also when it reads none at first. The run is never a dependency of a computation running around it (an
     * effect created in the run of another one), which would keep it live once disposed: as {@link _runBinding}, it is
     * untracked only when one is running.
     *
     * @throws The exception thrown by the first run: the effect is no longer watched.
     */
    public start(): void {
      const watcher = this._watcher = createEffectWatcher(nextEffectOrder());
      watcher.watch(this);
      try {
        Signal.subtle.currentComputed() ? Signal.subtle.untrack(() => this.get()) : this.get();
      } catch (error) {
        // The caller gets no effect to dispose: stop watching, or the effect would re-run forever
        watcher.unwatch(this);
        throw error;
      }
    }

    /**
     * Runs the effect a first time, synchronously, without watching it, then watches it when the run has read a signal.
     *
     * The computed signal is watched after its evaluation: becoming live, it subscribes to the signals the run read.
     * One of them may have changed after the run read it, as a signal written by the content the run renders (the input
     * of a component in the branch of an `@if`): becoming live, the computed signal finds it stale, and is not clean
     * either, though nothing notified the watcher. It is read again at once: the stale sources are evaluated again, and
     * the callback runs again only when one of them holds another value. Left stale, the effect would never run again,
     * since a later change of the source, finding it stale already, notifies nobody.
     *
     * @param order - The creation number of the effect.
     * @returns `true` when the effect is watched, `false` when the run read no signal.
     * @throws The exception thrown by the run, or by the one bringing the effect up to date: the effect is no longer
     *   watched.
     */
    public track(order: number): boolean {
      this.get();
      if (!Signal.subtle.hasSources(this)) {
        return false;
      }

      const watcher = this._watcher = createEffectWatcher(order);
      try {
        watcher.watch(this);
      } catch (error) {
        // The `watched` callback of a signal threw: the effect is watched all the same, and its run is not undone. The
        // error is reported in a microtask, as the one of an effect run by the queue
        rethrowLater(error);
      }

      try {
        // Returns at once when the effect is clean
        this.get();
      } catch (error) {
        watcher.unwatch(this);
        throw error;
      }

      return true;
    }

    /**
     * Runs the callback between the hooks, which run untracked, so the signals they read are not dependencies of the
     * effect.
     *
     * An error of `onBeforeRun`, where the previous run is cleaned up, is reported in a microtask and the callback runs all
     * the same: without its run, which reads the signals, the effect would depend on none and never run again. An effect
     * `onBeforeRun` disposed is over, its cleanup done: the callback does not run.
     *
     * @throws The exception thrown by the callback or by `onAfterRun`.
     */
    public run(): void {
      const options = this._options;
      if (options?.onBeforeRun) {
        try {
          Signal.subtle.untrack(options.onBeforeRun);
        } catch (error) {
          rethrowLater(error);
        }

        if (!this._watcher) {
          return;
        }
      }

      try {
        this._callback(this._first, this._second, this._third);
      } finally {
        if (options?.onAfterRun) {
          Signal.subtle.untrack(options.onAfterRun);
        }
      }
    }

    /**
     * Runs the effect at once, untracked by a computation running around it, when a signal it read changed since its last
     * run: its turn in the queue then finds it up to date. An effect running, suspended or disposed is left as it is.
     *
     * @throws The exception thrown by the run.
     */
    public settle(): void {
      if (this._watcher?.getPending().length) {
        Signal.subtle.currentComputed() ? Signal.subtle.untrack(() => this.get()) : this.get();
      }
    }

    /**
     * Disposes the effect: it calls `onCleanup`, untracked, then stops watching, severing the dependency chain, so the callback
     * never runs again, also when a run was already queued. An effect already disposed is left as it is, `onCleanup`
     * included, as a disposer called twice (a cleanup and the code of the application) expects.
     *
     * @throws The exception thrown by `onCleanup`, or by the `unwatched` callback of a signal it read: the effect is
     *   disposed all the same.
     */
    public dispose(): void {
      const watcher = this._watcher;
      if (!watcher) {
        return;
      }

      this._watcher = undefined;
      // Untracked, as the other hooks: an effect disposed by another one's run would make what it reads its dependencies
      const onCleanup = this._options?.onCleanup;
      try {
        if (onCleanup) {
          Signal.subtle.untrack(onCleanup);
        }
      } finally {
        // Suspended, it is no longer watched (see `suspend`)
        if (Signal.subtle.hasSinks(this)) {
          watcher.unwatch(this);
        }
      }
    }

    /**
     * Suspends the effect, as the component holding it leaves the document: it stops watching, severing the dependency
     * chain, so that nothing holds it nor runs it, a run already queued included, but keeps its watcher, so that
     * {@link resume} watches it again. `onCleanup` is not called: the effect is not over. An effect disposed or suspended
     * already is left as it is.
     *
     * N.B. Deliberate, to save memory: the effect keeps no flag, a suspended one being the one keeping its watcher
     * without being watched, which the signal tells (`hasSinks`): nothing else reads an effect. Do not add a field.
     *
     * @throws The exception thrown by the `unwatched` callback of a signal it read: the effect is suspended all the same.
     */
    public suspend(): void {
      if (this._watcher && Signal.subtle.hasSinks(this)) {
        this._watcher.unwatch(this);
      }
    }

    /**
     * Resumes a suspended effect, as the component holding it is inserted again: it watches it again, then reads it, so
     * that the callback runs at once, untracked by a computation running around it, when a signal it read changed while
     * it was suspended, and only then. An effect disposed or watched already is left as it is. One moving its own component
     * in its run, which suspends and resumes it, is only watched again: its run, not over, is the one up to date.
     *
     * @throws The exception thrown by the run, or by the `watched` callback of a signal it reads: the effect stays
     *   watched, as one whose run throws in the queue does.
     */
    public resume(): void {
      const watcher = this._watcher;
      if (!watcher || Signal.subtle.hasSinks(this)) {
        return;
      }

      try {
        watcher.watch(this);
      } finally {
        // Watched all the same when a `watched` callback throws: it shows the changes made while it was suspended
        if (!RUNNING.includes(this)) {
          runIfChanged(this);
        }
      }
    }
  };
}

/**
 * Reads an effect watched again, whose callback runs when a signal it read changed meanwhile, untracked by a computation
 * running around it. The error of an earlier run, which the computed signal keeps and throws at each read, was reported
 * already: only the one of a run started here is thrown.
 *
 * @param effect - The effect.
 * @throws The exception thrown by the callback, when it runs.
 */
function runIfChanged(effect: Signal.Computed<void>): void {
  const before = runs;
  try {
    Signal.subtle.currentComputed() ? Signal.subtle.untrack(() => effect.get()) : effect.get();
  } catch (error) {
    if (runs !== before) {
      throw error;
    }
  }
}

/**
 * The computation of the computed signal every effect is: the specification calls it with the computed signal as
 * `this`, the effect itself, so it is declared once for every effect.
 *
 * @param this - The effect.
 * @throws The exception thrown by the callback or by the `onAfterRun` of the effect.
 */
function computeEffect(this: InstanceType<ReturnType<typeof defineEffectClass>>): void {
  runs++;
  const depth = running++;
  RUNNING[depth] = this;
  try {
    DEV_MODE && DEVTOOLS.effect ? DEVTOOLS.effect(this, () => this.run()) : this.run();
  } finally {
    // N.B. Deliberate: assignments, never a call, which would overflow too after a stack overflow
    RUNNING[depth] = undefined;
    running = depth;
    DEV_MODE && checkNestedEffects(this);
  }
}

/**
 * Tells of an effect the application created, in development: created in the run of another one, which creates it again at each
 * run, it may be left running (see `checkNestedEffects`). The ones a binding of a template creates, rendering the content of
 * a block, are not: they go with the content.
 *
 * @param effect - The effect, or what disposes it where none was created, as on a server.
 * @param owner - The component or the directive whose `effect` created it, `undefined` for the standalone `effect()`.
 */
export function trackCreation(effect: Effect | NoArgsVoidFunction | { dispose(): void }, owner: object | undefined): void {
  const outer = RUNNING[running - 1];
  if (outer && !isTemplateEffect(outer) && effect instanceof EffectClass!) {
    recordNestedEffect(outer, effect, owner);
  }
}
