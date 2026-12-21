import { _COMPONENT, _selectAwaited, _SSR_MARKERS, type _Context } from '@xaendar/core';
import type { ReadonlyResource } from '@xaendar/core/signals';
import type { ServerOutput } from '../../types/server-output.type';

/**
 * A function of the module of a template rendering a branch of an `@await`, called with the component as `this`.
 */
type AwaitBranchFunction = (this: unknown, output: ServerOutput, context: _Context, error?: unknown) => void;

/**
 * Renders an `@await` block on the server, its branch selected as the browser selects it (see `_await` of
 * `@xaendar/core`): the `@error` with the error of the first resource in error, else the `@loading` while one loads,
 * else the content when every resource holds a value, else nothing. A component renders its template once its own
 * resources settle, so an `@await` listing them renders their outcome; a resource without owner never loads on the
 * server: it stays `idle`, selecting nothing unless it holds a `defaultValue`.
 *
 * The branch is written between the markers the browser finds the block by, `<!--xd-a:i-->`, `i` its index (`0` the
 * content, `1` the `@loading`, `2` the `@error`), written even when the block lacks it and renders nothing, or
 * `<!--xd-a-->` when none is selected, and `<!--/xd-a-->`, left out for the last node of its parent. An error with no
 * `@error` to show it is not reported: the browser reports it, once it selects it.
 *
 * @param out - The output.
 * @param context - The runtime context of the scope holding the block.
 * @param resources - The resources the block lists, in order.
 * @param content - Renders the content.
 * @param loading - Renders the `@loading`, `null` when the block has none.
 * @param error - Renders the `@error` with the error, `null` when the block has none.
 * @param last - Whether the block is the last node of its parent, written without the marker closing it, as the client
 *   renders it without anchor.
 */
export function _ssrAwait(out: ServerOutput, context: _Context, resources: readonly ReadonlyResource<unknown>[], content: AwaitBranchFunction, loading: AwaitBranchFunction | null, error: AwaitBranchFunction | null, last = false): void {
  const selected = _selectAwaited(resources);
  out.push(selected === null ? `<!--${_SSR_MARKERS.await}-->` : `<!--${_SSR_MARKERS.await}:${selected}-->`);
  const branch = selected === 0 ? content : selected === 1 ? loading : selected === 2 ? error : null;
  if (branch) {
    branch.call(context[_COMPONENT], out, context, selected === 2 ? resources.find(isFailed)!.error() : undefined);
  }

  if (!last) {
    out.push(`<!--/${_SSR_MARKERS.await}-->`);
  }
}

/**
 * Tells whether a resource is in error.
 *
 * @param resource - The resource.
 * @returns `true` for the status `error`.
 */
function isFailed(resource: ReadonlyResource<unknown>): boolean {
  return resource.status() === 'error';
}
