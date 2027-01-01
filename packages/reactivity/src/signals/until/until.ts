import type { NoArgsFunction } from '@xaendar/types';
import { createEffect } from '../../models/effect/effect';
import type { Effect } from '../../types/effect.type';
import { DEV_MODE } from '../../utils/dev-mode/dev-mode.util';
import { NODE } from '../node/node.symbol';
import type { ReadonlyResource } from '../types/resource.type';
import type { UntilOptions } from '../types/until-options.type';

/**
 * The values `until` goes on waiting past.
 */
type Falsy = false | 0 | 0n | '' | null | undefined;

/**
 * What `until` reads of the node of a resource (see `ResourceNode`).
 */
type WaitedNode = { readonly live: boolean | null | undefined, readonly options: { readonly owner: unknown } };

/**
 * Waits for a resource to end its load, `reload()` and `keepValue` included: the promise gives its value, whatever it is (an
 * empty list, `undefined`), and rejects with its error. One without params yet is waited for until they come. Called right
 * after a signal its params read was written, it waits for the load of the new params.
 *
 * A resource nothing will ever load rejects at once: one disposed, or one whose `owner` is `null` on a server. The one of a
 * component not connected yet is waited for.
 *
 * It follows the resource only until the promise settles: no owner to give. On a server it follows it too, where a guard
 * decides better from the `request` it receives.
 *
 * @example
 * ```ts
 * const signedIn: CanActivate = async ({ inject, signal }) => !!await until(inject(Session).user, { abortSignal: signal }) || '/login';
 * ```
 *
 * @template Value - The type of the value.
 * @param source - The resource.
 * @param options - What gives up the wait.
 * @returns A promise of the value loaded, or set.
 */
export function until<Value>(source: ReadonlyResource<Value>, options?: UntilOptions): Promise<Value>;
/**
 * Waits for the first truthy value of a signal, or of a function reading signals, the one it has already included. The
 * promise rejects with what the source throws.
 *
 * It follows the source only until the promise settles: no owner to give. A source that never gives a truthy value is
 * waited for, and kept in memory, as long as its signals live: give an `abortSignal` where the wait may be of no more use.
 * On a server, where nothing tells whether the signals of a page will still change, the wait may hold the page.
 *
 * @example
 * ```ts
 * await until(() => !this.saving());
 * ```
 *
 * @template Value - The type of the values of the source.
 * @param source - The signal, or a function reading signals.
 * @param options - What gives up the wait.
 * @returns A promise of the first truthy value.
 */
export function until<Value>(source: NoArgsFunction<Value>, options?: UntilOptions): Promise<Exclude<Value, Falsy>>;
/**
 * Waits for a resource or for a signal (see the overloads).
 *
 * N.B. Deliberate: an effect of `createEffect`, never `effect()`, which runs nothing on a server: the promise would never
 * settle there, even with the value already in the source. A resource is read a microtask later, once the effects waiting
 * to run did: its params changed just before would otherwise give the value of the ones before.
 *
 * @param source - The resource, the signal or the function.
 * @param options - What gives up the wait.
 * @returns A promise of the value.
 */
export function until(source: NoArgsFunction<unknown> | ReadonlyResource<unknown>, options?: UntilOptions): Promise<unknown> {
  const abortSignal = options?.abortSignal;
  return new Promise((resolve, reject) => {
    abortSignal?.throwIfAborted();
    let effect: Effect | undefined = undefined;
    let over = false;
    const end = (give: (result: unknown) => void, result: unknown): void => {
      over = true;
      effect?.dispose();
      abortSignal?.removeEventListener('abort', abort);
      give(result);
    };
    const abort = (): void => end(reject, abortSignal!.reason);
    abortSignal?.addEventListener('abort', abort);
    const follow = (): void => {
      // Aborted before it started
      if (over) {
        return;
      }

      effect = createEffect(settle);
      // Over in its first run, before there was an effect to dispose
      if (over) {
        effect.dispose();
      }
    };
    const settle = (): void => {
      try {
        const value = source();
        if (!('status' in source)) {
          value && end(resolve, value);
          return;
        }

        const status = source.status();
        if (status === 'error') {
          end(reject, source.error());
        } else if (status === 'resolved' || status === 'local') {
          end(resolve, value);
        } else if (neverLoads(source)) {
          end(reject, new Error(DEV_MODE
            ? 'until(): this resource never loads: it was disposed, or its owner is null on a server, where only the resources of the components load'
            : 'until: never loads'));
        }
      } catch (error) {
        end(reject, error);
      }
    };
    'status' in source ? queueMicrotask(follow) : follow();
  });
}

/**
 * Tells whether nothing will ever run the loader of a resource: its effect does not run, and no owner may start it.
 *
 * @param resource - The resource, neither settled nor in error.
 * @returns `true` for one disposed, or never started and whose `owner` is `null`.
 */
function neverLoads(resource: ReadonlyResource<unknown>): boolean {
  const { live, options } = (resource as unknown as (key: typeof NODE) => WaitedNode)(NODE);
  return live === null || !live && !options.owner;
}
