import { untracked } from '@xaendar/reactivity';
import { COMPONENT, MAX_BLOCK_RENDERS } from '../../costants';
import { _bindSite } from '../../signals/binding/binding';
import type { _Context } from '../../types/context.type';
import type { LetBinding } from '../../types/let-binding.type';
import { propagate, refreshesAtOnce, update } from '../context/context.util';
import { DEV_MODE } from '../dev-mode/dev-mode.util';

/**
 * Initializes a `@let` (a template variable), declared at the start of its scope (see `_declare`), with the
 * value of its expression, e.g. `@let total = price() * quantity();`: the expressions reading it read the value, as they
 * read any variable, never a signal.
 *
 * The expression is a binding (see `_bindSite`): when it reads a signal it is computed again whenever the signal
 * changes, and when it reads a variable of the template (the item of a `@for`, another `@let`) whenever the scope
 * holding it is refreshed with it. A new value is written into its slot, and the scope is refreshed with the identifier
 * of the `@let` (see `propagate`), so that the bindings reading it run again. The binding is a constant of the module
 * of the template (see `LetBinding`), holding the expression, the slot and the identifier of the `@let`.
 *
 * @param context - The context of the scope declaring the `@let`.
 * @param binding - The binding of the `@let`.
 */
export function _let(context: _Context, binding: LetBinding): void {
  _bindSite(context, binding, undefined, _runLet);
}

/**
 * Computes the value of a `@let` and writes it into its context: the callback of the binding of {@link _let}, shared by
 * every `@let`, which the compiler names in the binding. Only the expression is tracked: the first run initializes the
 * `@let`, a later one changing its value refreshes the scope with its identifier.
 *
 * What the refresh renders may write what the expression reads (the `onInit` of a component): the effect running is not
 * notified of a write made during its own run, so after a refresh it ran the value is computed again if something it was
 * computed from changed, and the scope refreshed again with a new one, at most `MAX_BLOCK_RENDERS` times, as an `@if`
 * renders again. In a refresh already running, what reads the `@let` runs after this run is over: a write notifies it as
 * any other.
 *
 * @param context - The context of the scope declaring the `@let`.
 * @param _target - Unused: a `@let` writes its scope.
 * @param binding - The binding of the `@let`.
 * @throws When what reads the `@let` keeps changing its value.
 */
export function _runLet(context: _Context, _target: unknown, binding: LetBinding): void {
  const { variable, id } = binding;
  if (!refreshesAtOnce(context, variable)) {
    if (update(context, variable, binding.value.call(context[COMPONENT], context))) {
      propagate(context, id);
    }

    return;
  }

  /*
    N.B. Deliberate: the expression runs in a `Computed` of its own, whose sources the effect then reads, so that it runs
    once per change. Compared with the one of another run after the refresh, a list the expression filters or sorts would
    be computed two or three times, and a value differing at each run though nothing changed (a new array, the time)
    could not be told from one the refresh changed
  */
  let runs = 0;
  const expression = new Signal.Computed(() => {
    runs++;
    return binding.value.call(context[COMPONENT], context);
  });
  for (let refreshes = 1; update(context, variable, follow(expression)); refreshes++) {
    const seen = runs;
    // The bindings run again by the refresh are not dependencies of the @let
    untracked(() => {
      propagate(context, id);
      // Runs the expression again only when a signal it read changed
      settle(expression);
    });
    if (runs === seen) {
      return;
    }

    if (refreshes === MAX_BLOCK_RENDERS) {
      throw new Error(DEV_MODE ? `A @let changed ${MAX_BLOCK_RENDERS} times in a row: what reads it keeps changing its value` : '@let: endless refreshes');
    }
  }
}

/**
 * Reads a `Computed`, making the effect running depend on the signals it read instead of on itself.
 *
 * @param expression - The `Computed`.
 * @returns Its value.
 * @throws The error it holds, the signals read until then tracked all the same.
 */
function follow(expression: Signal.Computed<unknown>): unknown {
  try {
    return untracked(() => expression.get());
  } finally {
    Signal.subtle.introspectSources(expression).forEach(settle);
  }
}

/**
 * Reads a signal for the dependency alone, or to bring it up to date: an error it holds is the one of who reads its value.
 *
 * @param signal - The signal.
 */
function settle(signal: Signal.State<unknown> | Signal.Computed<unknown>): void {
  try {
    signal.get();
  } catch {
    // Thrown again by the expression, unless it handles it
  }
}
