import { _getComponentRuntime, _setComponentRuntime, _setCreatedInputs, type _ComponentRuntime } from '@xaendar/core';
import type { NoArgsFunction } from '@xaendar/types';
import { ServerDocument } from '../../dom/server-document/server-document';
import { constructInRegistry } from '../../dom/server-html-element/server-html-element';
import type { ServerParentNode } from '../../dom/types/server-parent-node.type';
import type { RenderOptions } from '../../types/render-options.type';
import type { ServerPage } from '../../types/server-page.type';
import type { ServerRuntime } from '../../types/server-runtime.type';
import type { ServerStyles } from '../../types/server-styles.type';

/**
 * Does nothing: the disposer of an effect that never ran, the `destroy` of a component never rendered, and `onLeave`,
 * since the server removes no element.
 */
function noop(): void {
  // Nothing to dispose on the server
}

/**
 * Creates a component on the server: constructed in the registry of its scope, if any, its inputs set once to the values
 * their getters give, checked as in the browser; never rendered nor appended, the server writing no node.
 *
 * @param _owner - What would own the component in the browser.
 * @param component - The class of the component.
 * @param options - The options of `createComponent`: its scope and its inputs are read.
 * @returns The component, whose destruction does nothing.
 */
const createComponent: NonNullable<_ComponentRuntime['createComponent']> = (_owner, component, options) => {
  const element = options.scope ? constructInRegistry(component, options.scope.registry) : new component();
  _setCreatedInputs(element, component, options.properties);
  return { element, destroy: noop };
};

/**
 * Creates the runtime the components and the custom directives use while a page is rendered on the server: an effect
 * does not run, a component created by `createComponent` is constructed without being rendered, its inputs set once (see
 * {@link createComponent}), since the server writes HTML once and has no document to append it to, `onLeave` registers nothing, and `getTransferState` reads the transfer state of that page. The
 * events the components listen to are collected in it, for the event contract of the page, and the inline styles of the
 * elements written around the root of the page, for the `<style>` before it. The page has a document of its own, the
 * parent of its root (see `ServerElement.parentNode`), holding its request and its response (see `ServerPage`).
 *
 * @param state - The transfer state of the page, if any.
 * @param nonce - The nonce of the `Content-Security-Policy` of the response, if any.
 * @param page - The request and the response of the page, if any.
 * @returns The runtime.
 */
export function _createServerRuntime(state: RenderOptions['state'], nonce?: string, page?: ServerPage): ServerRuntime {
  return {
    events: new Set(),
    nonce,
    styles: { blocks: null },
    parent: new ServerDocument(page),
    started: [],
    ended: false,
    effect: () => noop,
    createComponent,
    getTransferState: key => state && Object.hasOwn(state, key) ? state[key] : undefined,
    onLeave: noop
  };
}

/**
 * Runs code of the components with the runtime of a page rendered on the server (see {@link _createServerRuntime}),
 * putting the previous one back afterwards: the rendering on the server runs the code of the components in synchronous
 * segments, so that the pages rendered at the same time never share a runtime, and a browser runtime in the same
 * process, such as the one of the tests, is never affected.
 *
 * @param runtime - The runtime of the page.
 * @param fn - The code.
 * @returns What the code returns.
 */
export function _runOnServer<Result>(runtime: _ComponentRuntime, fn: NoArgsFunction<Result>): Result {
  const previous = _setComponentRuntime(runtime);
  try {
    return fn();
  } finally {
    _setComponentRuntime(previous);
  }
}

/**
 * Renders the elements of a tree with its inline styles (see `ServerStyles`) and the node they are written into (see
 * `ServerRuntime.parent`), putting the ones of the tree around back afterwards: a declarative shadow root, or a part of
 * one rendered later, once the structural directives deciding whether it renders settle. Rendered outside of a page, by
 * code calling the helpers by itself, there are no styles to move: the elements keep their `style` attribute.
 *
 * @param styles - The inline styles of the tree, `undefined` outside of a page.
 * @param parent - The node the elements are written into.
 * @param fn - The rendering.
 * @returns What the rendering returns.
 */
export function _renderInTree<Result>(styles: ServerStyles | undefined, parent: ServerParentNode, fn: NoArgsFunction<Result>): Result {
  if (!styles) {
    return fn();
  }

  const runtime = _getComponentRuntime() as ServerRuntime;
  const previousStyles = runtime.styles;
  const previousParent = runtime.parent;
  runtime.styles = styles;
  runtime.parent = parent;
  try {
    return fn();
  } finally {
    runtime.styles = previousStyles;
    runtime.parent = previousParent;
  }
}
