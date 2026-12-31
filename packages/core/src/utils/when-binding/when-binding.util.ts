import type { _Effect as Effect } from '@xaendar/reactivity';
import { _runBinding } from '@xaendar/reactivity';
import type { Cleanup } from '../../types/cleanup.type';
import type { _Context } from '../../types/context.type';
import { addCleanup, disposeReporting, removeCleanup } from '../context/context.util';

/**
 * Binds the `when` expression of a block waiting for its triggers (`@defer`, `@hydrate`), as `_bindEffect` binds an
 * expression, returning what the context holds for it: the block unbinds it once it has fired (see {@link unbindWhen}),
 * since the expression is read no more.
 *
 * @template Run - The type of the block.
 * @param context - The context owning the block.
 * @param callback - Reads the expression of the block, firing it once it is truthy: a function of a module.
 * @param run - The block, which the callback receives.
 * @param reads - The identifiers of the variables of the template the expression reads, if any.
 * @returns What the context holds for the binding: the binding itself, when the expression reads variables of the
 *   template, its effect when it reads signals alone, `null` when it reads neither.
 */
export function bindWhen<Run>(context: _Context, callback: (run: Run) => void, run: Run, reads: readonly number[] | undefined): Cleanup | null {
  const effect = _runBinding(callback, run);
  const cleanup: Cleanup | null = reads ? { callback, first: run, second: undefined, third: undefined, reads, effect } : typeof effect === 'object' ? effect : null;
  if (cleanup) {
    addCleanup(context, cleanup);
  }

  return cleanup;
}

/**
 * Unbinds the `when` expression of a block that has fired (see {@link bindWhen}): its effect stops following the
 * signals it read, and the context no longer holds it nor runs it again when its variables change.
 *
 * N.B. Deliberate, to save memory: an effect left bound kept its computed signal, its watcher and its place among the
 * sinks of the signals it read for as long as the block lived, though a block that has fired reads its expression no
 * more. Do not leave it to the clearing of the context.
 *
 * @param context - The context owning the block.
 * @param cleanup - What the context holds for the binding, `null` when it holds nothing.
 */
export function unbindWhen(context: _Context, cleanup: Cleanup | null): void {
  if (cleanup) {
    removeCleanup(context, cleanup);
    // The binding of an expression reading variables holds its effect, which a refresh may have replaced
    disposeReporting('reads' in cleanup ? cleanup.effect : cleanup as Effect);
  }
}
