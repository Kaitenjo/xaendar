import { _getComponentRuntime, _serveResource, _setComponentRuntime, _setCreatedInputs, _streamedKeyOf, type _ComponentRuntime, type _ServerResource, type CreateComponentOptionsWithOptionalTarget } from '@xaendar/core';
import type { NoArgsFunction, NoArgsVoidFunction } from '@xaendar/types';
import { ServerDocument } from '../../dom/server-document/server-document';
import { constructInRegistry } from '../../dom/server-html-element/server-html-element';
import type { ServerParentNode } from '../../dom/types/server-parent-node.type';
import type { RenderOptions } from '../../types/render-options.type';
import type { ServerPage } from '../../types/server-page.type';
import type { ServerRuntime, ServerTryBlock } from '../../types/server-runtime.type';
import type { StreamedResource } from '../../types/server-stream.type';
import type { ServerStyles } from '../../types/server-styles.type';
import { _setCurrentLocale } from '../page-context/page-context.util';

/**
 * Does nothing: the disposer of an effect that never ran, the `destroy` of a component never rendered, and `onLeave`,
 * since the server removes no element.
 */
function noop(): void {
  // Nothing to dispose on the server
}

/**
 * Creates a component on the server: rendered into the HTML when a directive creates it into its element as it starts
 * (see `ServerRuntime.creation`), else constructed in the registry of its scope, if any, its inputs set once to the
 * values their getters give, checked as in the browser; then never rendered nor appended, the server writing no node.
 *
 * @param _owner - What would own the component in the browser.
 * @param component - The class of the component.
 * @param options - The options of `createComponent`: its target, its scope and its inputs are read.
 * @returns The component, whose destruction does nothing, but for one rendered, which leaves the HTML.
 */
const createComponent: NonNullable<_ComponentRuntime['createComponent']> = (_owner, component, options) => {
  const runtime = _getComponentRuntime() as Partial<ServerRuntime>;
  const { creation } = runtime;
  if (creation && (options.target as unknown) === creation.element) {
    // What the component creates as it renders is not of the directive
    runtime.creation = undefined;
    try {
      const created = creation.create(component, options as CreateComponentOptionsWithOptionalTarget<InstanceType<typeof component>>);
      if (created) {
        return created;
      }
    } finally {
      runtime.creation = creation;
    }
  }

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
 * started, its run waited for while the component collects them, else kept until its owner starts; without params yet,
 * kept until its owner or another of its resources gives them (see {@link startKept}).
 *
 * @param runtime - The runtime of the page.
 * @param resource - The resource.
 * @param owner - Its owner.
 * @returns What disposes of the resource for good: kept, it is never started.
 */
function takeResource(runtime: ServerRuntime, resource: _ServerResource, owner: object): NoArgsVoidFunction {
  runtime.resources.push(resource);
  const waits = runtime.resourceWaits.get(owner);
  if (waits === undefined || !serve(runtime, resource, owner, waits)) {
    const kept = runtime.keptResources.get(owner);
    kept ? kept.push(resource) : runtime.keptResources.set(owner, [resource]);
  }

  // Server only: a closure per resource costs a browser nothing
  return () => disposeResource(runtime, resource, owner);
}

/**
 * Starts a resource of a page, waited for unless the page follows it (see {@link isStreamed}).
 *
 * @param runtime - The runtime of the page.
 * @param resource - The resource.
 * @param owner - Its owner.
 * @param waits - What its owner waits for, `null` once it waits for nothing more.
 * @returns `false` when it did not start, having no params yet.
 */
function serve(runtime: ServerRuntime, resource: _ServerResource, owner: object, waits: Array<PromiseLike<unknown>> | null): boolean {
  const run = _serveResource(resource);
  if (typeof run === 'boolean') {
    run && _addTransferable(runtime, runtime.tryBlock, resource);
    return run;
  }

  // Not waited for, it is not transferred either: the component was written without its value
  if (waits && !isStreamed(runtime, resource, run)) {
    const { tryBlock } = runtime;
    waits.push(run.then(() => serveKept(runtime, owner, tryBlock)));
    _addTransferable(runtime, tryBlock, resource);
  }

  return true;
}

/**
 * Starts the resources of a component the value of another one just gave params to (`resource(() => this.user()?.id, …)`),
 * as a browser runs their effects again: the component waits for them too, and so on for the ones their values give
 * params to. Each resource starts once, so this ends.
 *
 * @param runtime - The runtime of the page.
 * @param owner - The component, waiting for its resources.
 * @param tryBlock - The `@try` whose content renders the component, if any.
 * @returns What settles once the ones started do, `undefined` when none is left or the page is over.
 */
function serveKept(runtime: ServerRuntime, owner: object, tryBlock: ServerTryBlock | undefined): Promise<unknown> | undefined {
  if (runtime.ended || !runtime.keptResources.get(owner)?.length) {
    return undefined;
  }

  return _runOnServer(runtime, () => {
    const previous = runtime.tryBlock;
    runtime.tryBlock = tryBlock;
    const waits = new Array<PromiseLike<unknown>>();
    runtime.resourceWaits.set(owner, waits);
    startKept(runtime, owner, waits);
    runtime.resourceWaits.set(owner, null);
    runtime.tryBlock = previous;
    return Promise.all(waits);
  });
}

/**
 * Starts the resources kept for an owner, the ones without params yet staying kept: tried again after each one started,
 * whose value, given at once, may be what they read.
 *
 * @param runtime - The runtime of the page.
 * @param owner - The owner.
 * @param waits - What the owner waits for, to which their runs are added.
 */
function startKept(runtime: ServerRuntime, owner: object, waits: Array<PromiseLike<unknown>>): void {
  // Read again at each step: a loader may create or dispose of other ones
  const kept = runtime.keptResources.get(owner) ?? [];
  for (let i = 0; i < kept.length; i++) {
    const resource = kept[i];
    if (serve(runtime, resource, owner, waits)) {
      const index = kept.indexOf(resource);
      index >= 0 && kept.splice(index, 1);
      i = -1;
    }
  }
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
  if (runtime.resourceWaits) {
    const waits = new Array<PromiseLike<unknown>>();
    runtime.resourceWaits.set(element, waits);
    startKept(runtime as ServerRuntime, element, waits);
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
 * Ends the collection of the runs a component waits for (see {@link _startResources}), once its `onInit` returned: the
 * resources it gave params to start too, as the browser starts them before it adopts the HTML of the component.
 *
 * @param element - The element of the component.
 * @returns The runs still in progress, `undefined` when none: the component is written at once.
 */
export function _endResourceWaits(element: object): Array<PromiseLike<unknown>> | undefined {
  const runtime = _getComponentRuntime() as ServerRuntime;
  const collected = (runtime as Partial<ServerRuntime>).resourceWaits?.get(element);
  if (!collected) {
    return undefined;
  }

  startKept(runtime, element, collected);
  runtime.resourceWaits.set(element, null);
  return collected.length ? collected : undefined;
}

/**
 * Runs code of the components with the runtime of a page rendered on the server (see {@link _createServerRuntime}),
 * putting the previous one back afterwards: the rendering on the server runs the code of the components in synchronous
 * segments, so that the pages rendered at the same time never share a runtime, and a browser runtime in the same
 * process, such as the one of the tests, is never affected. The `computed`s of the modules, shared by the pages, follow the
 * locale of the page from there on (see `_setCurrentLocale`).
 *
 * @param runtime - The runtime of the page.
 * @param fn - The code.
 * @returns What the code returns.
 */
export function _runOnServer<Result>(runtime: _ComponentRuntime, fn: NoArgsFunction<Result>): Result {
  const previous = _setComponentRuntime(runtime);
  _setCurrentLocale((runtime as Partial<ServerRuntime>).context?.locale);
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
