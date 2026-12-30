import { CustomDirective } from '../../models/custom-directive/custom-directive';
import { CustomElement } from '../../models/custom-element/custom-element';
import { _getAppliedDirectives } from '../applied-directives/applied-directives.util';

/**
 * Tells whether an element is a component.
 *
 * @param element - The element.
 * @returns `true` for a component whose class is defined and that is upgraded.
 */
export function isComponent(element: Element): element is CustomElement {
  return element instanceof CustomElement;
}

/**
 * Gives the state of the lifecycle of a component: `hydrating` while it waits to adopt what the server rendered,
 * `rendered` while it is in the document, `suspended` once removed with the DOM APIs.
 *
 * @param component - The component.
 * @returns The state.
 */
export function getLifecycleState(component: CustomElement): CustomElement['_xdState'] {
  return component['_xdState'];
}

/**
 * Finds the directives applied to an element: the host directives of a component, then the ones the template applies.
 *
 * @param element - The element.
 * @returns The directives.
 */
export function getAppliedDirectives(element: Element): CustomDirective[] {
  return _getAppliedDirectives(element, CustomDirective as unknown as new () => CustomDirective) ?? [];
}
