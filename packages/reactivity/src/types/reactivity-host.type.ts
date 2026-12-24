import type { NoArgsVoidFunction } from '@xaendar/types';
import type { EffectOptions } from '../signals/types/effect-options.type';
import type { ResourceOwner } from '../signals/types/resource.type';
import type { _ResourceEntry, _ServerResource } from './server-resource.type';

/**
 * What a framework built on the signals of this package takes in its hands, each member optional: the effects, and the
 * resources of its owners. `@xaendar/core` sets the runtime of its components as the host (see `_setReactivityHost`);
 * without one, every effect and every resource runs by itself.
 */
export type _ReactivityHost = {
  /**
   * Creates the effects of the standalone `effect()`, returning what disposes them: the effect itself, or a function.
   */
  readonly effect?: (fn: NoArgsVoidFunction, options?: EffectOptions) => NoArgsVoidFunction | { dispose(): void };
  /**
   * Takes a resource created with an owner, in place of the effect the owner would run it with, and returns what disposes
   * it for good: a server, where effects never run, starts it and waits for it (see `_serveResource`).
   */
  readonly resource?: (resource: _ServerResource, owner: ResourceOwner) => NoArgsVoidFunction;
  /**
   * Gives a resource holding a `key`, at its first run in a browser, the value a server loaded for it.
   *
   * @param owner - The owner of the resource.
   * @param readKey - Gives the key of the resource for the params it loads, `undefined` for a value never transferred:
   *   called only when the host may hold a value.
   * @param settle - Receives the value later, once, when the host returned `pending`: `undefined` when it does not come,
   *   and the resource loads by itself.
   * @returns The value, `pending` for one still to come, `undefined` when there is none: the resource calls its loader.
   */
  readonly adoptResource?: (owner: ResourceOwner, readKey: () => string | undefined, settle: (entry: _ResourceEntry | undefined) => void) => _ResourceEntry | 'pending' | undefined;
};
