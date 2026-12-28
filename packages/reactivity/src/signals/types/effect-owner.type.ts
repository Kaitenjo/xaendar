import type { NoArgsVoidFunction } from '@xaendar/types';
import type { EffectOptions } from './effect-options.type';

/**
 * What owns a `resource` or a `watch`: a component or a custom directive, whose `effect` runs it, so that it starts
 * once the owner is connected and is disposed when it is destroyed.
 */
export type EffectOwner = {
  /**
   * Creates an effect bound to the lifecycle of the owner.
   *
   * @param fn - The function to run.
   * @param options - The hooks of the effect.
   * @returns What disposes the effect ahead of the owner.
   */
  effect(fn: NoArgsVoidFunction, options?: EffectOptions): NoArgsVoidFunction;
};
