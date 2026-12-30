import type { _Context } from '../context.type';
import type { RenderElement } from '../render-element.type';

/**
 * A custom element rendered before its class was defined, while what merges its template with the host attributes of the
 * class was not installed (see `prepareHostMerge`).
 */
export type WaitingElement = {
  /**
   * The element, a constant of the module of the template rendering it.
   */
  readonly config: RenderElement;
  /**
   * The scope it was rendered in.
   */
  readonly context: _Context;
};
