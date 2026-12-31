import type { QueuedUpdate } from '../../types/queued-update.type';

/**
 * The watchers of the effects to run, in the order {@link queueWatcher} tells: shared by every effect, so that a round of
 * changes schedules a single microtask however many effects it reaches. Among them, the updates queued (see
 * {@link queueUpdate}), each one a function followed by its argument, or an object holding a number.
 */
const queue = /* @__PURE__ */ new Array<unknown>();

/**
 * The index of the next entry of {@link queue} to run.
 */
let position = 0;

/**
 * The index after the last update of {@link queue}: the entries from there on hold a creation number, which sorts them.
 */
let sorted = 0;

/**
 * Whether a microtask running the queue is scheduled.
 */
let scheduled = false;

/**
 * The key of the creation number of the watcher of an effect (see {@link createEffectWatcher}).
 */
const ORDER = Symbol('order');

/**
 * The watcher of an effect, holding the number telling when the effect was created.
 */
type OrderedWatcher = Signal.subtle.Watcher & { [ORDER]: number };

/**
 * An update queued among the effects, after the one created before its number (see {@link queueUpdate}).
 */
type OrderedUpdate = { readonly [ORDER]: number; readonly update: QueuedUpdate<unknown>; readonly argument: unknown };

/**
 * The number of the last effect created (see {@link nextEffectOrder}).
 */
let created = 0;

/**
 * Gives an effect being created its creation number, taken before its first run: the effects its run creates, the
 * bindings of the content a block renders, come after it.
 *
 * @returns The number.
 */
export function nextEffectOrder(): number {
  return ++created;
}

/**
 * Gives the creation number of an effect, held by its watcher.
 *
 * @param watcher - The watcher of the effect.
 * @returns The number.
 */
export function effectOrder(watcher: Signal.subtle.Watcher): number {
  return (watcher as OrderedWatcher)[ORDER];
}

/**
 * Creates the watcher of an effect, queued by {@link queueWatcher}.
 *
 * @param order - The creation number of the effect (see {@link nextEffectOrder}).
 * @returns The watcher.
 */
export function createEffectWatcher(order: number): Signal.subtle.Watcher {
  const watcher = new Signal.subtle.Watcher(queueWatcher as (this: Signal.subtle.Watcher) => void) as OrderedWatcher;
  watcher[ORDER] = order;
  return watcher;
}

/**
 * The `notify` callback of the watcher of every effect: the watcher is `this`. It queues the watcher, and schedules the
 * microtask running the queue unless it already is. A watcher notifies once, then waits until it runs and is re-armed,
 * so each effect is queued once however many changes arrive meanwhile; one notified while the queue runs, as by a signal
 * another effect writes, runs in the same round.
 *
 * Effects run in the order they were created, not notified: a watcher goes before the watchers queued after an effect
 * created after its own, so that the effect of a block (an `@if` reading a signal again after its content) runs before
 * the bindings of its content, which it may remove, and which would run with a state it rules out. An update queued
 * with no number (see {@link queueUpdate}) stays in place: the effects queued before it run before it.
 *
 * Its place is found by halving: a `@for` creates its rows from the last to the first, so a list updated in the order
 * it shows notifies them all from the newest, and a step back for each one queued after would cost the square of the rows.
 *
 * @param this - The watcher of the effect.
 */
export function queueWatcher(this: OrderedWatcher): void {
  enqueue(this);
}

/**
 * Queues an entry holding a creation number after the ones with the same number or a lower one, and schedules the
 * microtask running the queue unless it already is (see {@link queueWatcher}).
 *
 * @param entry - The watcher of an effect, or an update.
 */
function enqueue(entry: OrderedWatcher | OrderedUpdate): void {
  const order = entry[ORDER];
  let low = Math.max(position, sorted);
  let high = queue.length;
  // Notified mostly in creation order: most watchers are appended after one comparison
  if (low === high || orderOf(queue[high - 1]) <= order) {
    queue.push(entry);
  } else {
    while (low < high) {
      const middle = (low + high) >>> 1;
      orderOf(queue[middle]) > order ? high = middle : low = middle + 1;
    }

    queue.splice(low, 0, entry);
  }

  schedule();
}

/**
 * Schedules the microtask running the queue, unless it already is.
 */
function schedule(): void {
  if (!scheduled) {
    scheduled = true;
    queueMicrotask(runQueue);
  }
}

/**
 * Queues an update among the effects: `update` is called with `argument` once the effects queued before it have run, in
 * the same microtask, as an effect notified now would. It is how an effect has what it found applied after its own run:
 * a signal the effect read, written while the update is applied, as by the content it renders, runs the effect again,
 * while one written during the run of the effect itself would not.
 *
 * Given the creation number of an effect, the update runs right after its place among the ones queued instead: what decides whether
 * some content is rendered is applied before the effects of the content, created later, run with a state it rules out.
 *
 * N.B. Deliberate, to save memory: what is updated needs neither an effect of its own, reading a signal written only to
 * have it run, nor a closure, nor a method the queue would call. Do not create an effect for it.
 *
 * @template Argument - The type of the argument.
 * @param update - The function applying the update, a function of a module.
 * @param argument - Its argument.
 * @param order - The creation number of the effect it comes after, `undefined` to run after the ones queued so far
 *   and before the ones queued later.
 */
export function queueUpdate<Argument>(update: QueuedUpdate<Argument>, argument: Argument, order?: number): void {
  if (order !== undefined) {
    // Half a step after the effect, which runs first even when it is notified later
    enqueue({ [ORDER]: order + .5, update: update as QueuedUpdate<unknown>, argument });
    return;
  }

  sorted = queue.push(update, argument);
  schedule();
}

/**
 * Tells whether effects, or updates, are queued behind the one running, if any: only then an effect may have to be
 * settled before its turn (see `Effect.settle`).
 *
 * @returns `true` when one is.
 */
export function effectsQueued(): boolean {
  return position < queue.length;
}

/**
 * Runs the effects of the queued watchers and the queued updates, in order, the ones queued meanwhile included.
 *
 * An error thrown by an effect, or by an update, escapes the microtask, reaching the global error handler, as it did
 * when each effect had a microtask of its own: the entries after it run in another microtask, scheduled before the
 * error is rethrown.
 *
 * @throws The error thrown by an effect or by an update.
 */
function runQueue(): void {
  try {
    while (position < queue.length) {
      const entry = queue[position++];
      if (typeof entry === 'function') {
        // An update with no number is followed by its argument
        (entry as QueuedUpdate<unknown>)(queue[position++]);
      } else if ((entry as Partial<OrderedUpdate>).update) {
        (entry as OrderedUpdate).update((entry as OrderedUpdate).argument);
      } else {
        runWatcher(entry as Signal.subtle.Watcher);
      }
    }
  } catch (error) {
    position < queue.length ? queueMicrotask(runQueue) : resetQueue();
    throw error;
  }

  resetQueue();
}

/**
 * Returns the creation number of the effect of an entry of the queue.
 *
 * @param entry - The entry, holding a number.
 * @returns The number.
 */
function orderOf(entry: unknown): number {
  return (entry as OrderedWatcher)[ORDER];
}

/**
 * Runs the effect of a watcher, evaluating its computed signal when it is pending, then re-arms the watcher, so that the
 * next change notifies it again. The computed signal of a disposed effect is no longer watched, so it is not pending.
 *
 * @param watcher - The watcher of the effect.
 * @throws The error thrown by the effect.
 */
function runWatcher(watcher: Signal.subtle.Watcher): void {
  try {
    const pendings = watcher.getPending();
    for (let i = 0; i < pendings.length; i++) {
      pendings[i].get();
    }
  } finally {
    watcher.watch();
  }
}

/**
 * Empties the queue once every entry in it ran.
 */
function resetQueue(): void {
  queue.length = 0;
  position = sorted = 0;
  scheduled = false;
}
