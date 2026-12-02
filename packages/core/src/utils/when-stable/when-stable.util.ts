/**
 * The `setTimeout` of the environment the tests run in, read once this module is loaded, so that the fake timers of a
 * test runner, installed later by replacing the global one, do not stop {@link whenStable}.
 */
const schedule = globalThis.setTimeout;

/**
 * Waits for the work the changes made so far scheduled: the effects and the template updates they queue, which run in
 * microtasks, and the queries, which their `MutationObserver`s update in microtasks, along with the effects reading
 * them. It resolves in a task of its own, once every microtask ran, so that the DOM, the queries and what the effects
 * write can be read. It does not wait for what loads in the background, such as the modules of a `@defer` block: wait
 * for those with the `waitFor` of the test runner.
 *
 * @example
 * ```ts
 * element.shadowRoot!.querySelector('button')!.click();
 * await whenStable();
 * expect(element.shadowRoot!.textContent).toContain('1');
 * ```
 *
 * @returns Resolves once the effects, the template updates and the queries ran.
 */
export function whenStable(): Promise<void> {
  return new Promise<void>(resolve => schedule(resolve));
}
