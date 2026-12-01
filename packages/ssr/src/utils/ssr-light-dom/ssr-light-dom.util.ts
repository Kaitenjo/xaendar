import { _getComponentRuntime, type CustomElement } from '@xaendar/core';
import type { ServerHTMLElement } from '../../dom/server-html-element/server-html-element';
import type { ServerParentNode } from '../../dom/types/server-parent-node.type';
import type { ServerRuntime } from '../../types/server-runtime.type';

/**
 * Makes a component the parent of the components of its light DOM, which the code calling it writes after its start tag
 * (see `ServerRuntime.parent`), as they are its children in the browser: their code finds their ancestors through it.
 * A component written as an element without shadow root, whose class the server does not have, leaves the parent as it
 * is. The code calling it gives the parent it returns to {@link _ssrLeaveLightDom} once the light DOM is written.
 *
 * @param element - The element of the component, as `_ssrComponent` returns it.
 * @returns The parent of the elements around the component, `undefined` outside of a page.
 */
export function _ssrEnterLightDom(element: CustomElement | undefined): ServerParentNode | undefined {
  const runtime = _getComponentRuntime() as Partial<ServerRuntime>;
  const { parent } = runtime;
  if (parent && element) {
    runtime.parent = element as unknown as ServerHTMLElement;
  }

  return parent;
}

/**
 * Puts back the parent of the elements around a component once its light DOM is written (see {@link _ssrEnterLightDom}).
 *
 * @param parent - The parent `_ssrEnterLightDom` returned, `undefined` outside of a page.
 */
export function _ssrLeaveLightDom(parent: ServerParentNode | undefined): void {
  if (parent) {
    (_getComponentRuntime() as ServerRuntime).parent = parent;
  }
}
