import type { Function } from '@xaendar/types';
import type { _Context } from '../../types/context.type';
import type { RenderElement } from '../../types/render-element.type';

/**
 * What the server wrote on the elements being adopted and nothing wrote again yet (see `trackStale`), by element: the
 * names of `class`, `style` and `part` after their attribute (`class on`, `style order`), the other attributes by their
 * name (`title`). What writes one of them takes it out, and what is left is removed.
 */
export const staleKeys = /* @__PURE__ */ new WeakMap<Element, Set<string>>();

/**
 * What fills {@link staleKeys} and removes what is left: installed by what may adopt an element after the state changed,
 * a `@hydrate`, a component waiting for a trigger and the parts of a streamed page (see `enableStaleRemoval`).
 *
 * N.B. Deliberate, for the size of the bundles: the other applications rendered on the server link none of it. Do not
 * import it where the elements are rendered or adopted.
 */
export const STALE_REMOVAL: { track?: Function<[element: Element, config: RenderElement, context: _Context], void>, remove?: Function<[element: Element], void> } = {};
