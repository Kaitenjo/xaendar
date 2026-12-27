import type { NoArgsVoidFunction } from '@xaendar/types';
import type { ArmedTriggers } from '../models/armed-triggers/armed-triggers';
import type { Cleanup } from './cleanup.type';
import type { _Context } from './context.type';
import type { HydrateBlock } from './hydrate-block.type';
import type { NodeBlock } from './node-block.type';
import type { RecordedEvents } from './recorded-events.type';

/**
 * A `@hydrate` block while it waits (see `_hydrate`): where it is, and how far it got. It is what the context owning
 * it disposes (see `dispose`), released once its content is rendered or hydrated.
 */
export type HydrateRun = {
  /**
   * The parent HTML element the block is rendered into.
   */
  readonly parentNode: HTMLElement;
  /**
   * The context owning the block.
   */
  readonly parentContext: _Context;
  /**
   * The slot of the container of the block in the context owning it (see `_ScopeLayout`): it holds the scope owning the
   * nodes the server rendered until the content adopts them, when the block is at the top of a scope (see
   * `HydrateBlock.track`) and the server rendered some, then the context of the content.
   */
  readonly slot: number;
  /**
   * The block, as the node strategy opened it.
   */
  readonly nodeBlock: NodeBlock;
  /**
   * The triggers and the content.
   */
  readonly block: HydrateBlock;
  /**
   * The triggers armed to hydrate the content, `null` before they are armed and once they are disarmed.
   */
  armed: ArmedTriggers<HydrateRun> | null;
  /**
   * The triggers armed to load the modules of the content, `null` without any and once they are disarmed.
   */
  prefetchArmed: ArmedTriggers<HydrateRun> | null;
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
   * The nodes the server rendered, owned by the context until the content adopts them.
   */
  serverNodes: readonly Node[];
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
   * Whether a trigger fired.
   */
  fired: boolean;
  /**
   * Whether the modules of the content failed to load, once a trigger fired: the next interaction of the user with the
   * content loads them again.
   */
  failed: boolean;
  /**
   * Whether the content adopted the nodes of the server.
   */
  hydrated: boolean;
  /**
   * Whether an event on the content fires the block.
   */
  interaction: boolean;
  /**
   * Whether an event on the content loads its modules.
   */
  prefetchInteraction: boolean;
  /**
   * The events recorded on the content until it is hydrated, `undefined` when none is.
   */
  recorded: RecordedEvents | undefined;
  /**
   * The load of the modules of the content, `undefined` until it starts and once it failed.
   */
  loaded: Promise<unknown> | undefined;
  /**
   * Stops following the parts of a streamed page, `undefined` in any other page.
   */
  unlisten: NoArgsVoidFunction | undefined;
  /**
   * Stops the block when the context owning it is cleared, disarming its triggers: a function of the module of
   * `_hydrate`, called with the block as `this`.
   */
  readonly dispose: (this: HydrateRun) => void;
  /**
   * Disarms the triggers of the block, as the component holding it is suspended.
   */
  readonly suspend: (this: HydrateRun) => void;
  /**
   * Arms again the triggers of the block, as the component holding it resumes.
   */
  readonly resume: (this: HydrateRun) => void;
};
