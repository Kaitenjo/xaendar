import { _COMPONENT, _getComponentRuntime, type _Context } from '@xaendar/core';
import type { ServerOutput } from '../../types/server-output.type';
import type { ServerRuntime } from '../../types/server-runtime.type';
import { _renderInTree } from '../server-runtime/server-runtime.util';

/**
 * Renders the content of a `@hydrate` block on the server, telling the page that the browser needs none of its modules
 * yet: it loads them once a trigger fires, so the page preloads none of them (see `ServerStyles.inert`). The parts of
 * the content rendered later are told too, since they render with the styles of the block.
 *
 * @param out - The output.
 * @param context - The runtime context of the scope holding the block.
 * @param content - Renders the content into an output.
 */
export function _ssrHydrate(out: ServerOutput, context: _Context, content: (this: unknown, out: ServerOutput, context: _Context) => void): void {
  const { styles, parent } = _getComponentRuntime() as Partial<ServerRuntime>;
  const render = () => content.call(context[_COMPONENT], out, context);
  if (!styles || styles.inert) {
    // Outside of a page nothing is preloaded, and in another @hydrate nothing already is
    render();
    return;
  }

  // The rules are the ones of the tree around: the same map, created here when no element of it needed it yet
  styles.blocks ??= new Map();
  _renderInTree({ ...styles, inert: true }, parent!, render);
}
