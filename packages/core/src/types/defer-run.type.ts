import type { ArmedTriggers } from '../models/armed-triggers/armed-triggers';
import type { Cleanup } from './cleanup.type';
import type { _Context } from './context.type';
import type { DeferBlock } from './defer-block.type';
import type { DeferBlockState } from './defer-testing/defer-block-state.type';

/**
 * A `@defer` block while it has something left to do (see `_defer`): how far it got, and what it armed. It is what the
 * context owning it disposes (see `dispose`), and it is released once its last part is shown: where it renders, and
 * the context of the part shown, are in its container (see `POSITION`, `CONTENT`).
 *
 * N.B. Deliberate, to save memory: the block holds neither the node it renders into, nor its anchor, nor the slot of
 * its container, which its context and its configuration give, and its fields are all set when it is created, so that
 * every block has the same shape. Do not add them back.
 */
export type DeferRun = {
  /**
   * The context owning the block.
   */
  readonly parentContext: _Context;
  /**
   * The triggers, the content and the blocks following it.
   */
  readonly block: DeferBlock;
  /**
   * The triggers armed to render the content, `null` before they are armed and once they are disarmed.
   */
  armed: ArmedTriggers<DeferRun> | null;
  /**
   * The triggers armed to load the modules of the content, `null` without any, before they are armed and once they
   * are disarmed.
   */
  prefetchArmed: ArmedTriggers<DeferRun> | null;
  /**
   * What the context owning the block holds for the binding of its `when` expression, `null` without one, when the
   * expression reads neither a signal nor a variable, and once the block has fired.
   */
  when: Cleanup | null;
  /**
   * What the context owning the block holds for the binding of the `when` expression following `prefetch` (see `when`).
   */
  prefetchWhen: Cleanup | null;
  /**
   * When the `@placeholder` has been shown for its minimum, `0` without a minimum.
   */
  placeholderEnd: number;
  /**
   * When the `@loading` has been shown for its minimum, `0` while it is not shown.
   */
  loadingEnd: number;
  /**
   * Whether the context owning the block is not destroyed.
   */
  active: boolean;
  /**
   * Whether the component holding the block is suspended (see `suspendScope`), removed from the document with the DOM
   * APIs: what the block renders meanwhile is suspended too, or it would run, and hold the component, for good.
   */
  suspended: boolean;
  /**
   * Whether a trigger, or a test, rendered a part following the `@placeholder`.
   */
  fired: boolean;
  /**
   * Whether the modules loaded, or failed to.
   */
  settled: boolean;
  /**
   * The part shown.
   */
  state: DeferBlockState;
  /**
   * The load of the modules of the content, `undefined` until it starts and once a prefetch failed.
   */
  loaded: Promise<unknown> | undefined;
  /**
   * Stops the block when the context owning it is cleared, disarming its triggers: a function of the module of
   * `_defer`, called with the block as `this`.
   */
  readonly dispose: (this: DeferRun) => void;
  /**
   * Disarms the triggers of the block, as the component holding it is suspended.
   */
  readonly suspend: (this: DeferRun) => void;
  /**
   * Arms again the triggers of the block, as the component holding it resumes.
   */
  readonly resume: (this: DeferRun) => void;
};
