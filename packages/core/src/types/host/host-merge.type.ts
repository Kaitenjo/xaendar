import type { _Context } from '../context.type';
import type { RenderElement } from '../render-element.type';

/**
 * Prepares an element, before its bindings are applied, to merge what its template writes with the host attributes of
 * the component it is: its attributes (`_prepareAttributes`), or its `class`, its `style` and its `part`
 * (`_prepareStyling`).
 */
export type HostMerge = (element: Element, config: RenderElement, context: _Context) => void;
