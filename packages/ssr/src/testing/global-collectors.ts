/**
 * Receives what goes through a function of the global scope a helper of the tests replaces while it runs.
 *
 * @template Collected - What it receives.
 */
type Collector<Collected> = (collected: Collected) => void;

/**
 * Starts collecting what goes through a function of the global scope, until the function it returns is called.
 *
 * @template Collected - What is collected.
 */
type Collect<Collected> = (collector: Collector<Collected>) => VoidFunction;

/**
 * Gives a value to the collectors active at a moment, the ones still active.
 *
 * @template Collected - What is collected.
 * @param collected - The value.
 * @returns Whether a collector received it.
 */
type Deliver<Collected> = (collected: Collected) => boolean;

/**
 * Replaces a function of the global scope while at least one collector is active, the collections of helpers running at
 * the same time (fixtures rendered with `Promise.all`, observations overlapping) sharing one replacement: each value goes
 * to every collector active, and the function found at the start is put back when the last one stops, whatever the
 * order they stop in, unless the test replaced it meanwhile (a spy), which is left as it is. The next collection then
 * wraps the function found, the replacement left inside it passing the values on and collecting nothing more.
 *
 * @template Fn - The type of the function.
 * @template Collected - What is collected.
 * @param read - Reads the function.
 * @param write - Writes the function.
 * @param wrap - Gives the replacement of a function: it calls `snapshot` to take the collectors active, then gives what
 *   it collects to the function `snapshot` returned, which tells whether one of them, still active, received it, and
 *   calls the function.
 * @returns Starts a collection: its function stops it, the first time it is called.
 */
function patchGlobal<Fn, Collected>(read: () => Fn, write: (fn: Fn) => void, wrap: (original: Fn, snapshot: () => Deliver<Collected>) => Fn): Collect<Collected> {
  // One entry per collection, so that a collector given to two of them is told apart
  const collections = new Array<{ readonly collector: Collector<Collected> }>();
  const snapshot = (): Deliver<Collected> => {
    const taken = [...collections];
    return collected => {
      // A collector stopping meanwhile receives the value all the same
      const active = taken.filter(collection => collections.includes(collection));
      for (let i = 0; i < active.length; i++) {
        active[i].collector(collected);
      }

      return active.length > 0;
    };
  };
  let installed: { readonly original: Fn, readonly replacement: Fn } | null = null;

  return collector => {
    if (!installed) {
      const original = read();
      installed = { original, replacement: wrap(original, snapshot) };
      write(installed.replacement);
    }

    const collection = { collector };
    collections.push(collection);
    let stopped = false;
    return () => {
      if (stopped) {
        return;
      }

      stopped = true;
      collections.splice(collections.indexOf(collection), 1);
      if (!collections.length) {
        const { original, replacement } = installed!;
        installed = null;
        if (read() === replacement) {
          write(original);
        }
      }
    };
  };
}

/**
 * Whether a warning is being collected: a replacement of `console.warn` left inside a spy of the test, or inside the
 * next replacement, finds the warning it passes on already collected.
 */
let collectingWarning = false;

/**
 * Collects the arguments of each `console.warn` call, still writing it, until the function it returns is called (see
 * {@link patchGlobal}: a warning goes to every collector active).
 *
 * @param collector - Receives the arguments of each warning.
 * @returns Stops collecting, the first time it is called.
 */
export const collectWarnings: Collect<unknown[]> = patchGlobal<typeof console.warn, unknown[]>(() => console.warn, warn => {
  console.warn = warn;
}, (warn, snapshot) => function (this: Console, ...args: unknown[]): void {
  if (collectingWarning) {
    warn.apply(this, args);
    return;
  }

  collectingWarning = true;
  try {
    snapshot()(args);
    warn.apply(this, args);
  } finally {
    collectingWarning = false;
  }
});

/**
 * Collects the errors the microtasks queued with `queueMicrotask` throw, which then reach neither the console nor the
 * test runner, until the function it returns is called (see {@link patchGlobal}). An error goes to the collectors
 * active when its microtask was queued, the ones still active when it is thrown: a collection started meanwhile does
 * not receive it. One thrown while none of them is active (a microtask queued before a collection started, or running
 * once the collections active when it was queued stopped) is thrown, as it would have been.
 *
 * @param collector - Receives each error.
 * @returns Stops collecting, the first time it is called.
 */
export const collectMicrotaskErrors: Collect<unknown> = patchGlobal<typeof queueMicrotask, unknown>(() => globalThis.queueMicrotask, queue => {
  globalThis.queueMicrotask = queue;
}, (queue, snapshot) => (callback: VoidFunction) => {
  const deliver = snapshot();
  queue(() => {
    try {
      callback();
    } catch (error) {
      if (!deliver(error)) {
        throw error;
      }
    }
  });
});
