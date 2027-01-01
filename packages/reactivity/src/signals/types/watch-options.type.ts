import type { EffectOwner } from './effect-owner.type';

/**
 * The options of `watch`.
 *
 * @template Value - The type of the value watched.
 * @template Immediate - Whether the callback runs with the first value too.
 */
export type WatchOptions<Value, Immediate extends boolean = boolean> = {
  /**
   * The component or the directive the watch belongs to (`this`): it starts once the owner is connected and stops when
   * the owner is destroyed. `null` is for a watch living as long as the application (the one of a store module): it starts
   * at once and lives until what `watch` returns is called, so that in a component it would outlive it.
   */
  readonly owner: EffectOwner | null;
  /**
   * Whether the callback runs with the first value too, the previous one being `undefined`. Defaults to `false`.
   */
  readonly immediate?: Immediate;
  /**
   * Tells whether a value is the previous one, given first as the `equals` of a signal gives it, so that the callback does
   * not run. Defaults to `Object.is`, on each value when several sources are watched.
   */
  readonly equals?: (previous: Value, value: Value) => boolean;
};
