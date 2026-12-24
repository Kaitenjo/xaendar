import { _resourceRunsEnded as resourceRunsEnded } from '@xaendar/reactivity';
import type { WhenStableOptions } from '../../types/when-stable/when-stable-options.type';

/**
 * The `setTimeout` of the environment the tests run in, read once this module is loaded, so that the fake timers of a
 * test runner, installed later by replacing the global one, do not stop {@link whenStable} itself: a loader waiting for
 * a timer they control still settles only once the test moves their clock.
 */
const schedule = globalThis.setTimeout;

/**
 * Waits for the work the changes made so far scheduled: the effects and the template updates they queue, which run in
 * microtasks, and the queries, which their `MutationObserver`s update in microtasks, along with the effects reading
 * them; then for the resources loading (`resource()`), and for what their values update in turn, until no resource
 * loads any longer. It resolves in a task of its own, once every microtask ran, so that the DOM, the queries and what
 * the effects write can be read. A run superseded or aborted (new params, `reload()`, the component destroyed) is not
 * waited for, but a loader that never settles keeps it waiting, in the next tests too until the resource is disposed
 * (its component destroyed: a component removed with the DOM APIs keeps loading), as does a loader waiting for a timer
 * the fake timers control: pass `{ resources: false }` to read the state a resource shows while it loads, or to move
 * the fake clock yourself. It does not wait for the modules of a `@defer` block: wait for those with the `waitFor` of
 * the test runner.
 *
 * @example
 * ```ts
 * element.shadowRoot!.querySelector('button')!.click();
 * await whenStable();
 * expect(element.shadowRoot!.textContent).toContain('1');
 * ```
 *
 * @param options - Whether to wait for the resources loading.
 * @returns Resolves once the effects, the template updates, the queries and the resources loading ran.
 */
export async function whenStable(options?: WhenStableOptions): Promise<void> {
  const resources = options?.resources ?? true;
  let ended: Promise<unknown> | undefined;
  do {
    await ended;
    await new Promise<void>(resolve => schedule(resolve));
    ended = resources ? resourceRunsEnded() : undefined;
  } while (ended);
}
