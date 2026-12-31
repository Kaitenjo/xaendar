/**
 * An effect: the `Signal.Computed` its callback runs in, watched by a `Signal.subtle.Watcher` of its own (see
 * `createEffect`).
 */
export type Effect = Signal.Computed<void> & {
  /**
   * The creation number of the effect, which the queue runs the effects by. Not to be read once it is disposed.
   */
  readonly order: number;
  /**
   * Runs the callback between the hooks: called by the computed signal the effect is, while it tracks the signals read.
   */
  run(): void;
  /**
   * Runs the effect at once, instead of at its turn in the queue, when a signal it read changed: what decides whether
   * some work is still to be done (the binding of a block), before the work.
   */
  settle(): void;
  /**
   * Disposes the effect: it calls `onCleanup`, then stops watching, so the callback never runs again.
   */
  dispose(): void;
  /**
   * Suspends the effect: it stops watching, keeping its watcher, so that nothing holds it nor runs it until it resumes.
   */
  suspend(): void;
  /**
   * Resumes a suspended effect: it watches it again and runs it at once when a signal it read changed meanwhile.
   */
  resume(): void;
};
