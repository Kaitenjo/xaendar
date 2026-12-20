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
 * @param wrap - Gives the replacement of a function: it calls `collect` with what it collects, which tells whether a
 *   collector received it, and calls the function.
 * @returns Starts a collection: its function stops it, the first time it is called.
 */
function patchGlobal<Fn, Collected>(read: () => Fn, write: (fn: Fn) => void, wrap: (original: Fn, collect: (collected: Collected) => boolean) => Fn): Collect<Collected> {
  const collectors = new Array<Collector<Collected>>();
  const collect = (collected: Collected): boolean => {
    // A collector stopping meanwhile receives the value all the same
    const active = [...collectors];
    for (let i = 0; i < active.length; i++) {
      active[i](collected);
    }

    return active.length > 0;
  };
  let installed: { readonly original: Fn, readonly replacement: Fn } | null = null;

  return collector => {
    if (!installed) {
      const original = read();
      installed = { original, replacement: wrap(original, collect) };
      write(installed.replacement);
    }

    collectors.push(collector);
    let stopped = false;
    return () => {
      if (stopped) {
        return;
      }

      stopped = true;
      collectors.splice(collectors.indexOf(collector), 1);
      if (!collectors.length) {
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
}, (warn, collect) => function (this: Console, ...args: unknown[]): void {
  if (collectingWarning) {
    warn.apply(this, args);
    return;
  }

  collectingWarning = true;
  try {
    collect(args);
    warn.apply(this, args);
  } finally {
    collectingWarning = false;
  }
});

/**
 * Collects the errors the microtasks queued with `queueMicrotask` throw, which then reach neither the console nor the
 * test runner, until the function it returns is called (see {@link patchGlobal}: an error goes to every collector
 * active when it is thrown). An error thrown while no collector is active, a microtask queued meanwhile running once
 * the last one stopped, is thrown, as it would have been.
 *
 * @param collector - Receives each error.
 * @returns Stops collecting, the first time it is called.
 */
export const collectMicrotaskErrors: Collect<unknown> = patchGlobal<typeof queueMicrotask, unknown>(() => globalThis.queueMicrotask, queue => {
  globalThis.queueMicrotask = queue;
}, (queue, collect) => (callback: VoidFunction) => queue(() => {
  try {
    callback();
  } catch (error) {
    if (!collect(error)) {
      throw error;
    }
  }
}));
