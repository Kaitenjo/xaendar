import type { NoArgsVoidFunction } from '@xaendar/types';
import type { CoreRuntime } from '../../types/runtime.type';
import type { CauseView, ProfileView, UpdateView, WorkView } from '../../types/update-view.type';
import { toText } from '../../utils/describe-value/describe-value.util';

/**
 * How many runs of an update are sent.
 */
const MAX_WORK = 200;

/**
 * How many writes of an update are sent.
 */
const MAX_CAUSES = 50;

/**
 * The options of the computed signals reading the ones written: the `equals` of the application is not theirs to call.
 */
const ALWAYS_READ = { equals: (): boolean => false };

/**
 * What a run is about, told once the update ends: naming it takes longer than many runs.
 */
export type Subject = () => Pick<WorkView, 'owner' | 'label'>;

/**
 * A run being timed.
 */
type Run = {
  /**
   * Whether it renders a component or runs an effect.
   */
  readonly kind: WorkView['kind'];
  /**
   * What it is about.
   */
  readonly subject: Subject;
  /**
   * How many runs hold it.
   */
  readonly depth: number;
  /**
   * How long it took.
   */
  total: number;
  /**
   * How long the runs it holds took.
   */
  held: number;
};

/**
 * An update not ended yet.
 */
type Update = {
  /**
   * When it began.
   */
  readonly at: number;
  /**
   * The writes: the node of the signal, what it held and what it holds, written when they happened.
   */
  readonly causes: (Omit<CauseView, 'name'> & { readonly node: object })[];
  /**
   * The runs.
   */
  readonly work: Run[];
};

/**
 * What a component cost.
 */
type Cost = { -readonly [Key in keyof ProfileView]: ProfileView[Key] };

/**
 * Records the updates of the application while the panel asks for them: the signals written, the effects and the renders
 * they caused, and how long each took. What happens up to the end of a task is one update.
 *
 * Writes are seen by wrapping `Signal.State.prototype.set`, only while recording: the runtime calls nothing for them. A
 * write counts when it changed the signal for its readers, whatever its value: a signal with an `equals` of its own may
 * be written with the value it holds, a resource always holds `undefined`. A writable computed signal sets a signal of its own
 * at every write, so the runtime tells whether its value changed (see `readWritten`).
 */
export class Recorder {
  /**
   * The method the recorder wraps, `undefined` while it does not record.
   */
  private _original: typeof Signal.State.prototype.set | undefined;
  /**
   * The wrapper, to tell whether something else wrapped it in turn.
   */
  private _wrapper: typeof Signal.State.prototype.set | undefined;
  /**
   * The update going on.
   */
  private _update: Update | undefined;
  /**
   * The runs begun and not ended.
   */
  private readonly _running = new Array<Run>();
  /**
   * What each component cost, by its name.
   */
  private readonly _costs = new Map<string, Cost>();
  /**
   * How many updates ended.
   */
  private _count = 0;

  /**
   * @param _core - The runtime of the application.
   * @param _nameSignal - Gives the name of a signal.
   * @param _onUpdate - Called when an update ends.
   */
  constructor(private readonly _core: CoreRuntime, private readonly _nameSignal: (node: object) => string, private readonly _onUpdate: (update: UpdateView, profile: readonly ProfileView[]) => void) { }

  /**
   * Whether it records.
   */
  public get active(): boolean {
    return this._original !== undefined;
  }

  /**
   * Starts recording, forgetting what it recorded before.
   */
  public start(): void {
    if (this._original) {
      return;
    }

    this._costs.clear();
    this._count = 0;
    const recorder = this;
    const { prototype } = Signal.State;
    const original = prototype.set;
    this._original = original;
    this._wrapper = prototype.set = function set(this: Signal.State<unknown>, value: unknown): void {
      if (!recorder.active) {
        original.call(this, value);
        return;
      }

      // Read through a computed signal, which runs again only when the write changed the signal
      let changed: boolean;
      const reader = new Signal.Computed(() => {
        changed = true;
        return this.get();
      }, ALWAYS_READ);
      const previous = Signal.subtle.untrack(() => reader.get());
      changed = false;
      original.call(this, value);
      const next = Signal.subtle.untrack(() => reader.get());
      if (changed) {
        recorder._cause(this, previous, next);
      }
    };
  }

  /**
   * Stops recording. The update going on is lost.
   */
  public stop(): void {
    // Wrapped in turn by something else, the wrapper stays, passing the writes on
    if (this._wrapper && Signal.State.prototype.set === this._wrapper) {
      Signal.State.prototype.set = this._original!;
    }

    this._original = undefined;
    this._wrapper = undefined;
    this._update = undefined;
  }

  /**
   * Times a run.
   *
   * @param kind - Whether it renders a component or runs an effect.
   * @param subject - What it is about.
   * @param run - The run.
   * @param counts - Tells, once it ended, whether it is shown: a component waiting to hydrate connects without
   *   rendering.
   * @throws What the run throws.
   */
  public time(kind: WorkView['kind'], subject: Subject, run: NoArgsVoidFunction, counts?: () => boolean): void {
    const { work } = this._open();
    const timed: Run = { kind, subject, depth: this._running.length, total: 0, held: 0 };
    const index = work.push(timed) - 1;
    this._running.push(timed);
    const start = performance.now();
    try {
      run();
    } finally {
      timed.total = performance.now() - start;
      this._running.pop();
      const holder = this._running.at(-1);
      if (holder) {
        holder.held += timed.total;
      }

      if (counts?.() === false) {
        work.splice(index, 1);
      }
    }
  }

  /**
   * Records a write.
   *
   * @param written - The node written.
   * @param previous - What it held.
   * @param next - What it holds.
   */
  private _cause(written: object, previous: unknown, next: unknown): void {
    const signal = this._core.readWritten(written);
    if (signal?.unchanged) {
      return;
    }

    const { causes } = this._open();
    if (causes.length < MAX_CAUSES) {
      causes.push(signal
        ? { node: signal.node, next: toText(signal.value, this._core) }
        : { node: written, previous: toText(previous, this._core), next: toText(next, this._core) });
    }
  }

  /**
   * Gives the update going on, starting one when there is none: it ends with the task, after the microtasks running the
   * effects.
   *
   * @returns The update.
   */
  private _open(): Update {
    if (!this._update) {
      const update: Update = this._update = { at: performance.now(), causes: [], work: [] };
      setTimeout(() => this._close(update));
    }

    return this._update;
  }

  /**
   * Ends an update, unless the recording stopped meanwhile.
   *
   * @param update - The update.
   */
  private _close(update: Update): void {
    if (this._update !== update) {
      return;
    }

    this._update = undefined;
    const work = update.work.map(({ kind, subject, depth, total, held }): WorkView => ({ kind, ...subject(), depth, total, self: total - held }));
    for (const { kind, owner, self } of work) {
      let cost = this._costs.get(owner);
      if (!cost) {
        this._costs.set(owner, cost = { owner, renders: 0, runs: 0, time: 0 });
      }

      cost[kind === 'render' ? 'renders' : 'runs']++;
      cost.time += self;
    }

    const view: UpdateView = {
      id: ++this._count,
      at: update.at,
      duration: work.reduce((sum, { depth, total }) => depth ? sum : sum + total, 0),
      causes: update.causes.map(({ node, previous, next }) => ({ name: this._nameSignal(node), previous, next })),
      work: work.slice(0, MAX_WORK),
      more: Math.max(0, work.length - MAX_WORK)
    };
    this._onUpdate(view, Array.from(this._costs.values(), cost => ({ ...cost })));
  }
}
