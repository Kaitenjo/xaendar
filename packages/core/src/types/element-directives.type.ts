import type { _Context } from './context.type';
import type { ElementBinding } from './element-binding.type';
import type { RenderElement } from './render-element.type';

/**
 * The steps applying the conditional bindings and the directives of an element, given to the render of the elements that
 * may apply them, and left out of the bundle of an application whose templates apply none (see `_renderPlainElement`).
 */
export type ElementDirectives = {
  /**
   * Removes from an element adopted from the HTML of the server what the branches of its conditional bindings no longer
   * selected wrote, before anything else is written on it.
   */
  readonly adopt: (element: Element, context: _Context, config: RenderElement) => void,
  /**
   * Binds the conditional bindings before the element is mounted, returning what applies the directives of the branches
   * selected meanwhile once it is, if the element has conditional bindings.
   */
  readonly bind: (element: Element, context: _Context, config: RenderElement) => ElementBinding | undefined,
  /**
   * Applies the directives once the element is mounted: the ones of the branches selected meanwhile, then its own.
   */
  readonly apply: (element: Element, context: _Context, config: RenderElement, binding: ElementBinding | undefined) => void
};
