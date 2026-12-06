import type { NoArgsVoidFunction } from '@xaendar/types';
import type { EffectOptions } from '../../signals/types/effect-options.type';
import type { _Context } from '../../types/context.type';
import type { Unlistener } from '../../types/unlistener.type';
import { _getComponentRuntime } from '../component-runtime/component-runtime.util';
import { addOwnCleanup, releaseCleanup } from '../context/context.util';
import { DEV_MODE } from '../dev-mode/dev-mode.util';

/**
 * An effect a component created before its first connection, in its constructor or a field initializer: the removal of
 * the component disposes it, and its next connection creates it again, since no code of the component runs twice
 * before it.
 */
type InstanceEffect = {
  /**
   * The function of the effect.
   */
  readonly fn: NoArgsVoidFunction;
  /**
   * The options of the effect.
   */
  readonly options: EffectOptions | undefined;
  /**
   * What disposes the effect created last.
   */
  effect: Unlistener;
  /**
   * Whether the application disposed the effect: it is not created again.
   */
  released: boolean;
};

/**
 * What a component created before its first connection (see {@link InstanceEffect}).
 */
type InstanceCreations = {
  /**
   * Its effects.
   */
  readonly effects: InstanceEffect[];
  /**
   * Whether it created a component too, which a removal destroys for good.
   */
  components: boolean;
  /**
   * Whether a removal disposed them, so that the next connection creates the effects again.
   */
  stopped: boolean;
};

/**
 * What the components created before their first connection, by component.
 *
 * N.B. Deliberate, to save memory: a side collection, so that the components creating nothing before their connection,
 * almost all of them, keep no field for it. Do not add one to `CustomElement`.
 */
const creations = new WeakMap<object, InstanceCreations>();

/**
 * Gets the record of what a component created before its first connection, creating it.
 *
 * @param owner - The component.
 * @returns The record.
 */
function creationsOf(owner: object): InstanceCreations {
  let record = creations.get(owner);
  if (!record) {
    record = { effects: [], components: false, stopped: false };
    creations.set(owner, record);
  }

  return record;
}

/**
 * Keeps an effect a component created before its first connection, so that a connection following its removal creates
 * it again (see {@link restartInstanceCreations}).
 *
 * @param owner - The component.
 * @param fn - The function of the effect.
 * @param options - The options of the effect.
 * @param effect - What disposes the effect created.
 * @returns The effect kept, which {@link releaseInstanceEffect} disposes.
 */
export function keepInstanceEffect(owner: object, fn: NoArgsVoidFunction, options: EffectOptions | undefined, effect: Unlistener): InstanceEffect {
  const kept: InstanceEffect = { fn, options, effect, released: false };
  creationsOf(owner).effects.push(kept);
  return kept;
}

/**
 * Disposes an effect kept by {@link keepInstanceEffect}, the one created last, for good.
 *
 * @param context - The context of the component holding it.
 * @param kept - The effect.
 */
export function releaseInstanceEffect(context: _Context, kept: InstanceEffect): void {
  kept.released = true;
  releaseCleanup(context, kept.effect);
}

/**
 * Records that a component created another one before its first connection.
 *
 * @param owner - The component.
 */
export function keepInstanceComponent(owner: object): void {
  creationsOf(owner).components = true;
}

/**
 * Tells that the removal of a component disposed what it created before its first connection, if anything.
 *
 * @param owner - The component.
 */
export function stopInstanceCreations(owner: object): void {
  const record = creations.get(owner);
  if (record) {
    record.stopped = true;
  }
}

/**
 * Creates again, in the context of a component connected after its removal, the effects it created before its first
 * connection and did not dispose, in their order. The components it created then are not: in development, a warning
 * tells to create them in `onInit`, which runs at each connection.
 *
 * @param owner - The component.
 * @param name - The name of its class, for the warning.
 * @param context - Its context.
 */
export function restartInstanceCreations(owner: object, name: string, context: _Context): void {
  const record = creations.get(owner);
  if (!record?.stopped) {
    return;
  }

  record.stopped = false;
  const { effects } = record;
  let kept = 0;
  for (let i = 0; i < effects.length; i++) {
    const effect = effects[i];
    if (!effect.released) {
      effects[kept++] = effect;
      effect.effect = _getComponentRuntime().effect(effect.fn, effect.options);
      addOwnCleanup(context, effect.effect);
    }
  }

  effects.length = kept;
  if (DEV_MODE && record.components) {
    console.warn(`${name} created a component in its constructor or in a field initializer, which its removal destroyed: inserted again, it does not create it again. Create it in onInit, which runs at each connection`);
  }
}
