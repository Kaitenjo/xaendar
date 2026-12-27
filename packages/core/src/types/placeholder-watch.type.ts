import type { ArmedTriggers } from '../models/armed-triggers/armed-triggers';
import type { DeferRun } from './defer-run.type';
import type { TriggerHandle } from './triggers/trigger-handle.type';
import type { TriggerList } from './triggers/trigger-list.type';
import type { Trigger } from './triggers/trigger.type';

/**
 * The triggers of a `@defer` watching the elements of a `@placeholder` whose blocks may replace them (see
 * `watchPlaceholder`): what disarms them, in the list they belong to.
 */
export type PlaceholderWatch = TriggerHandle & {
  /**
   * The block.
   */
  readonly run: DeferRun;
  /**
   * The triggers of the block, or the ones loading its modules, whatever they watch.
   */
  readonly triggers: readonly Trigger[];
  /**
   * The list the triggers belong to.
   */
  readonly list: TriggerList;
  /**
   * What tells of the nodes added to the node of the block and removed from it.
   */
  readonly observer: MutationObserver;
  /**
   * The elements watched now.
   */
  elements: readonly Element[];
  /**
   * The triggers armed on them: a list of their own, disarmed alone when the elements change.
   */
  armed: ArmedTriggers<TriggerList>;
};
