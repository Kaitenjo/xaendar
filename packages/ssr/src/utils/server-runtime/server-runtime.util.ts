import { _getComponentRuntime, _serveResource, _setComponentRuntime, _setCreatedInputs, _streamedKeyOf, type _ComponentRuntime, type _ServerResource } from '@xaendar/core';
import type { NoArgsFunction, NoArgsVoidFunction } from '@xaendar/types';
import { ServerDocument } from '../../dom/server-document/server-document';
import { constructInRegistry } from '../../dom/server-html-element/server-html-element';
import type { ServerParentNode } from '../../dom/types/server-parent-node.type';
import type { RenderOptions } from '../../types/render-options.type';
import type { ServerPage } from '../../types/server-page.type';
import type { ServerRuntime, ServerTryBlock } from '../../types/server-runtime.type';
import type { StreamedResource } from '../../types/server-stream.type';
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
 * The runtime of a server between the renders of its pages, where the code of a component goes on after an `await`: no
 * effect runs, which nothing would ever dispose of, no resource loads, and there is no page to read a state from.
 */
const IDLE_RUNTIME: _ComponentRuntime = {
  effect: () => noop,
  createComponent,
  getTransferState: () => undefined,
  onLeave: noop
};

// Not where a DOM is, a browser or the one a test emulates: the components rendered there run in it as well
if (typeof document === 'undefined') {
  _setComponentRuntime(IDLE_RUNTIME);
}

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
  const runtime: ServerRuntime = {
    events: new Set(),
    modules: new Set(),
    nonce,
    styles: { blocks: null },
    parent: new ServerDocument(page),
    started: [],
    context: { definitionWaits: [] },
    ended: false,
    effect: () => noop,
    createComponent,
    resource: (resource, owner) => takeResource(runtime, resource, owner),
    resources: [],
    transferable: [],
    keptResources: new Map(),
    resourceWaits: new Map(),
    tryBlock: undefined,
    getTransferState: key => state && Object.hasOwn(state, key) ? state[key] : undefined,
    onLeave: noop
  };
  return runtime;
}

/**
 * Takes a resource of a page (see `ServerRuntime.resource`): started at once when its owner is a component already
 * started, its run waited for while the component collects them, else kept until its owner starts.
 *
 * @param runtime - The runtime of the page.
 * @param resource - The resource.
 * @param owner - Its owner.
 * @returns What disposes of the resource for good: kept, it is never started.
 */
function takeResource(runtime: ServerRuntime, resource: _ServerResource, owner: object): NoArgsVoidFunction {
  runtime.resources.push(resource);
  const waits = runtime.resourceWaits.get(owner);
  if (waits === undefined) {
    const kept = runtime.keptResources.get(owner);
    kept ? kept.push(resource) : runtime.keptResources.set(owner, [resource]);
  } else {
    const run = _serveResource(resource);
    if (run && waits && isStreamed(runtime, resource, run)) {
      return () => disposeResource(runtime, resource, owner);
    }

    // Not waited for: transferred only when the component was written with its value, settled at once
    if (run && waits) {
      waits.push(run);
    }

    if (waits || !run) {
      _addTransferable(runtime, runtime.tryBlock, resource);
    }
  }

  // Server only: a closure per resource costs a browser nothing
  return () => disposeResource(runtime, resource, owner);
}

/**
 * Disposes of a resource of a page for good (see {@link takeResource}): kept, it is no longer started; started, its run
 * in progress is aborted, giving back the status it had (a loading of new params is then not transferred), while a
 * value it settled on stays, transferred, as the HTML shows it.
 *
 * @param runtime - The runtime of the page.
 * @param resource - The resource.
 * @param owner - Its owner.
 */
function disposeResource(runtime: ServerRuntime, resource: _ServerResource, owner: object): void {
  const kept = runtime.keptResources.get(owner);
  const index = kept ? kept.indexOf(resource) : -1;
  if (index >= 0) {
    kept!.splice(index, 1);
  }

  resource.onCleanup();
}

/**
 * Starts the resources a component created before it started, as a browser starts its effects once its inputs are set,
 * before its `onInit`: the ones it creates until its `onInit` returns start at once, and the component is written once
 * their runs settle (see {@link _endResourceWaits}). Outside of a page, as by code calling the helpers by itself, no
 * resource is served.
 *
 * @param element - The element of the component.
 */
export function _startResources(element: object): void {
  const runtime = _getComponentRuntime() as Partial<ServerRuntime>;
  const waits = runtime.resourceWaits;
  if (!waits) {
    return;
  }

  const collected = new Array<PromiseLike<void>>();
  waits.set(element, collected);
  const kept = runtime.keptResources!.get(element);
  if (kept) {
    runtime.keptResources!.delete(element);
    for (let i = 0; i < kept.length; i++) {
      const run = _serveResource(kept[i]);
      if (run) {
        if (isStreamed(runtime as ServerRuntime, kept[i], run)) {
          continue;
        }

        collected.push(run);
      }

      _addTransferable(runtime as ServerRuntime, runtime.tryBlock, kept[i]);
    }
  }
}

/**
 * Tells whether a page does not wait for a resource: loading, declared with `stream` and a `key`, in a page
 * `renderToStream` renders. The page then tells the browser to wait for its value, which follows it (see `ServerStream`).
 *
 * @param runtime - The runtime of the page.
 * @param resource - The resource, started.
 * @param run - Its run.
 * @returns `true` when the page does not wait for it.
 */
function isStreamed({ stream }: ServerRuntime, resource: _ServerResource, run: PromiseLike<void>): boolean {
  const key = stream && _streamedKeyOf(resource);
  if (key === undefined) {
    return false;
  }

  const streamed: StreamedResource = { key, resource, run, awaited: false, written: false };
  stream!.resources.set(resource, streamed);
  stream!.announced.push(streamed);
  return true;
}

/**
 * Adds a resource to the ones whose value the HTML of a page shows (see `ServerRuntime.transferable`): to the `@try`
 * whose content renders it, if any, until that block is written, nothing once it renders its `@catch`.
 *
 * @param runtime - The runtime of the page.
 * @param block - The innermost `@try` whose content renders, if any.
 * @param resource - The resource.
 */
export function _addTransferable(runtime: ServerRuntime, block: ServerTryBlock | undefined, resource: _ServerResource): void {
  if (!block) {
    runtime.transferable.push(resource);
  } else if (block.transferable) {
    block.transferable.push(resource);
  }
}

/**
 * Ends the collection of the runs a component waits for (see {@link _startResources}), once its `onInit` returned.
 *
 * @param element - The element of the component.
 * @returns The runs still in progress, `undefined` when none: the component is written at once.
 */
export function _endResourceWaits(element: object): Array<PromiseLike<void>> | undefined {
  const waits = (_getComponentRuntime() as Partial<ServerRuntime>).resourceWaits;
  const collected = waits?.get(element);
  if (!collected) {
    return undefined;
  }

  waits!.set(element, null);
  return collected.length ? collected : undefined;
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
