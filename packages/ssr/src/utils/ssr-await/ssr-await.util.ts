import { _COMPONENT, _getComponentRuntime, _selectAwaited, _SSR_MARKERS, _toServerResource, type _Context } from '@xaendar/core';
import type { ReadonlyResource } from '@xaendar/reactivity';
import type { ServerOutput } from '../../types/server-output.type';
import type { ServerRuntime } from '../../types/server-runtime.type';
import type { StreamedResource } from '../../types/server-stream.type';
import type { ServerStyles } from '../../types/server-styles.type';
import { renderLater } from '../abandon-output/abandon-output.util';
import { _renderInTree, _runOnServer } from '../server-runtime/server-runtime.util';

/**
 * A function of the module of a template rendering a branch of an `@await`, called with the component as `this`.
 */
type AwaitBranchFunction = (this: unknown, output: ServerOutput, context: _Context, error?: unknown) => void;

/**
 * The index of the `@loading` of an `@await`.
 */
const LOADING = 1;

/**
 * Renders an `@await` block on the server, its branch selected as the browser selects it (see `_await` of
 * `@xaendar/core`): the `@error` with the error of the first resource in error, else the `@loading` while one loads,
 * else the content when every resource holds a value, else nothing. A component renders its template once its own
 * resources settle, so an `@await` listing them renders their outcome; a resource whose owner is `null` never loads on the
 * server: it stays `idle`, selecting nothing unless it holds a `defaultValue`.
 *
 * The branch is written between the markers the browser finds the block by, `<!--xd-a:i-->`, `i` its index (`0` the
 * content, `1` the `@loading`, `2` the `@error`), written even when the block lacks it and renders nothing, or
 * `<!--xd-a-->` when none is selected, and `<!--/xd-a-->`, left out for the last node of its parent. An error with no
 * `@error` to show it is not reported: the browser reports it, once it selects it.
 *
 * In a page `renderToStream` renders, the `@loading` of a block whose resources loading are all declared with `stream` gives
 * its place, once they settle, to the branch they select, which a later part of the page holds (see `streamParts`): its
 * marker names the part, `<!--xd-a:1:3-->`.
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
  const branches = [content, loading, error];
  const selected = _selectAwaited(resources);
  const part = selected === LOADING ? addPart(context, resources, branches) : undefined;
  out.push(`<!--${_SSR_MARKERS.await}${selected === null ? '' : `:${selected}`}${part === undefined ? '' : `:${part}`}-->`);
  renderBranch(out, context, resources, branches, selected);

  if (!last) {
    out.push(`<!--/${_SSR_MARKERS.await}-->`);
  }
}

/**
 * Renders the branch of an `@await` its resources select.
 *
 * @param out - The output.
 * @param context - The runtime context of the scope holding the block.
 * @param resources - The resources the block lists.
 * @param branches - The branches, by index, `null` for one the block lacks.
 * @param selected - The index of the branch, `null` for none.
 */
function renderBranch(out: ServerOutput, context: _Context, resources: readonly ReadonlyResource<unknown>[], branches: ReadonlyArray<AwaitBranchFunction | null>, selected: number | null): void {
  if (selected !== null) {
    branches[selected]?.call(context[_COMPONENT], out, context, resources.find(isFailed)?.error());
  }
}

/**
 * Adds to a streamed page the part holding what an `@await` renders once its resources settle.
 *
 * @param context - The runtime context of the scope holding the block.
 * @param resources - The resources the block lists.
 * @param branches - The branches, by index.
 * @returns The number of the part, `undefined` when the page streams none, or waits for nothing of the ones loading: the
 *   browser then renders the block by itself.
 */
function addPart(context: _Context, resources: readonly ReadonlyResource<unknown>[], branches: ReadonlyArray<AwaitBranchFunction | null>): number | undefined {
  const runtime = _getComponentRuntime() as ServerRuntime;
  const { stream, parent } = runtime;
  if (!stream) {
    return undefined;
  }

  const loading = new Array<StreamedResource>();
  for (let i = 0; i < resources.length; i++) {
    if (resources[i].status() === 'loading') {
      const streamed = stream.resources.get(_toServerResource(resources[i]));
      if (!streamed) {
        return undefined;
      }

      loading.push(streamed);
    }
  }

  // Its values follow the page with its content
  loading.forEach(streamed => streamed.awaited = true);
  const id = ++stream.count;
  stream.parts.set(id, {
    id,
    resources: loading,
    render: block => {
      const styles: ServerStyles = { blocks: null, part: id };
      const selected = _selectAwaited(resources);
      const previous = runtime.tryBlock;
      runtime.tryBlock = block;
      try {
        const output = renderLater([], output => _runOnServer(runtime, () => _renderInTree(styles, parent, () => renderBranch(output, context, resources, branches, selected))));
        return { selected, output, styles };
      } finally {
        runtime.tryBlock = previous;
      }
    }
  });
  return id;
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
