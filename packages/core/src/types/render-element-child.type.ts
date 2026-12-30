import type { RenderElement } from './render-element.type';
import type { TextBinding } from './text-binding.type';

/**
 * A child of an element in the list its description holds (see `RenderElement.children`): a static text, the binding of
 * an interpolation, or an element holding only what `_renderPlainElement` renders.
 */
export type RenderElementChild = string | TextBinding | RenderElement;
