/**
 * The runs of the resources loading in the tests, each ending once its loader settles or it is aborted, `undefined`
 * outside of them: `@xaendar/core/testing` creates it once imported (see {@link testResources}), so that a page keeps
 * no run of its resources.
 */
let runs: Set<Promise<void>> | undefined;

/**
 * Lets `whenStable` wait for the resources loading from now on: called by `@xaendar/core/testing` once imported.
 */
export function testResources(): void {
  runs ??= new Set();
}

/**
 * Keeps a run of a resource loading in the tests until it ends, once the resource holds what its loader settled on or
 * the run is aborted (new params, `reload()`, `set()`, the resource disposed): a run superseded never holds
 * `whenStable`, whatever its loader does. Nothing outside of the tests.
 *
 * @param settled - Settles, never rejecting, once the resource holds what the loader settled on.
 * @param signal - The signal of the run.
 */
export function trackResourceRun(settled: PromiseLike<void>, signal: AbortSignal): void {
  // Aborted already, by its loader writing the resource: its signal tells nothing more
  if (!runs || signal.aborted) {
    return;
  }

  const kept = runs;
  const run: Promise<void> = new Promise<void>(resolve => {
    settled.then(resolve);
    signal.addEventListener('abort', () => resolve(), { once: true });
  }).then(() => {
    kept.delete(run);
  });
  kept.add(run);
}

/**
 * Waits for the runs of the resources loading in the tests (see {@link trackResourceRun}).
 *
 * @returns A promise settling once they end, `undefined` when none is loading.
 */
export function resourceRunsEnded(): Promise<unknown> | undefined {
  return runs?.size ? Promise.all(runs) : undefined;
}
