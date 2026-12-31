import type { EffectOptions } from '@xaendar/reactivity';
import type { NoArgsVoidFunction } from '@xaendar/types';
import type { _Context } from '../../types/context.type';
import type { Unlistener } from '../../types/unlistener.type';
import { _getComponentRuntime } from '../component-runtime/component-runtime.util';
import { addOwnCleanup, appendExact, releaseCleanup } from '../context/context.util';
import { DEV_MODE } from '../dev-mode/dev-mode.util';

/**
 * An effect a component or a directive created before its first connection, in its constructor or a field initializer:
 * created only at the connection, so that an element never connected (a clone, an element created and dropped)
 * subscribes nothing, and created again at the next connection of a component after the framework destroyed it, which disposed it,
 * since no code of the component runs twice before it.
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
   * What disposes the effect created last, `null` before the connection creates it.
   */
  effect: Unlistener | null;
  /**
   * The context holding the effect created last, `null` as `effect` is.
   */
  context: _Context | null;
  /**
   * Whether the application disposed the effect: it is not created again.
   */
  released: boolean;
};

/**
 * What a component or a directive created before its first connection (see {@link InstanceEffect}).
 */
type InstanceCreations = {
  /**
   * Its effects, in an array of their exact number, which lives as long as the owner (see `appendExact`).
   */
  effects: InstanceEffect[];
  /**
   * Whether it created a component too, which a removal destroys for good.
   */
  components: boolean;
  /**
   * Where its effects are: `waiting` for the first connection, `started` by a connection, `stopped` by a removal, so
   * that the next connection creates them again.
   */
  state: 'waiting' | 'started' | 'stopped';
  /**
   * How many times its effects were started: a start whose first runs removed or moved the owner, which stopped them or
   * started them again in a nested connection, tells it was overtaken.
   */
  starts: number;
};

/**
 * What the components and the directives created before their first connection, by owner.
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
    record = { effects: [], components: false, state: 'waiting', starts: 0 };
    creations.set(owner, record);
  }

  return record;
}

/**
 * Keeps an effect a component or a directive created before its first connection, which creates it (see
 * {@link startInstanceCreations}), as a connection of a component following its removal does again.
 *
 * @param owner - The component or the directive.
 * @param fn - The function of the effect.
 * @param options - The options of the effect.
 * @returns A function disposing the effect for good.
 */
export function keepInstanceEffect(owner: object, fn: NoArgsVoidFunction, options: EffectOptions | undefined): NoArgsVoidFunction {
  const kept: InstanceEffect = { fn, options, effect: null, context: null, released: false };
  const record = creationsOf(owner);
  record.effects = appendExact(record.effects, kept);
  // Created here, it closes over the effect alone
  return () => releaseInstanceEffect(kept);
}

/**
 * Disposes an effect kept by {@link keepInstanceEffect} for good: the one created last, if any, and the next ones a
 * connection would create.
 *
 * @param kept - The effect.
 */
function releaseInstanceEffect(kept: InstanceEffect): void {
  kept.released = true;
  if (kept.effect) {
    releaseCleanup(kept.context!, kept.effect);
    kept.effect = kept.context = null;
  }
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
 * Tells that the removal of a component disposed what it, or one of its host directives, created before its first
 * connection, if anything: the clearing of its context disposed the effects, which the next connection creates again.
 *
 * @param owner - The component or the host directive.
 */
export function stopInstanceCreations(owner: object): void {
  const record = creations.get(owner);
  if (record) {
    record.state = 'stopped';
    const { effects } = record;
    for (let i = 0; i < effects.length; i++) {
      effects[i].effect = effects[i].context = null;
    }
  }
}

/**
 * Creates, in the context of a component or of a directive being connected, the effects it created before its first
 * connection and did not dispose, in their order: at its first connection, and at the one of a component following its
 * removal. The components a component created then are not created again: in development, a warning tells to create
 * them in `onInit`, which runs at each connection.
 *
 * The first run of an effect may remove the owner, which stops its connection, or move it, whose nested connection
 * starts the effects again: the start is then over, the effect it created disposed, since the removal cleared the
 * context it would join and the nested start created its own.
 *
 * @param owner - The component or the directive.
 * @param name - The name of its class, for the warning.
 * @param context - Its context.
 * @returns `false` when a first run removed or moved the owner: its connection must stop.
 */
export function startInstanceCreations(owner: object, name: string, context: _Context): boolean {
  const record = creations.get(owner);
  if (!record || record.state === 'started') {
    return true;
  }

  const restarted = record.state === 'stopped';
  record.state = 'started';
  const start = ++record.starts;
  const { effects } = record;
  // The disposed ones are dropped first: a first run throwing halfway leaves none twice in the list
  let kept = 0;
  for (let i = 0; i < effects.length; i++) {
    if (!effects[i].released) {
      effects[kept++] = effects[i];
    }
  }

  effects.length = kept;
  for (let i = 0; i < kept; i++) {
    const effect = effects[i];
    // Disposed by the first run of an earlier one
    if (effect.released) {
      continue;
    }

    const created = _getComponentRuntime().effect(effect.fn, effect.options);
    // Removed or moved by its first run: registered nowhere, so only disposed
    if (record.state !== 'started' || record.starts !== start) {
      releaseCleanup(context, created);
      return false;
    }

    addOwnCleanup(context, created);
    effect.effect = created;
    effect.context = context;
    // Disposed by its own first run, through the disposer `effect()` returned before it existed
    if (effect.released) {
      releaseInstanceEffect(effect);
    }
  }

  if (DEV_MODE && restarted && record.components) {
    console.warn(`${name} created a component in its constructor or in a field initializer, which its removal destroyed: inserted again, it does not create it again. Create it in onInit, which runs at each connection`);
  }

  return true;
}
