import type { _ComponentRuntime, _ServerResource } from '@xaendar/core';
import type { ServerParentNode } from '../dom/types/server-parent-node.type';
import type { PageContext } from './page-context.type';
import type { ServerCreation } from './server-creation.type';
import type { ServerStream } from './server-stream.type';
import type { ServerStyles } from './server-styles.type';

/**
 * A `@try` whose content renders (see `_ssrTry`), told by the components of its content rendered later, once their
 * resources settle, whether their template threw: in a browser their first render is in the `@try`, which catches it.
 */
export type ServerTryBlock = {
  /**
   * Whether a part of its content waits for resources, rendered later: the block is written once they settle.
   */
  waits: boolean;
  /**
   * Whether a part rendered later threw: the block writes its `@catch`.
   */
  failed: boolean;
  /**
   * What the first part failing threw, given to the `@catch`.
   */
  error: unknown;
  /**
   * The resources its content was written with (see `ServerRuntime.transferable`), until the block is written: handed to
   * the outer block, or to the page, when it writes its content, dropped (`null`) when it writes its `@catch`, whose HTML
   * holds none of them.
   */
  transferable: _ServerResource[] | null;
};

/**
 * The runtime of a page rendered on the server.
 */
export type ServerRuntime = _ComponentRuntime & {
  /**
   * What the code of the page knows of it, also after an `await`: its locale and the elements it waits for.
   */
  readonly context: PageContext;
  /**
   * Renders a component a directive creates into its element as it starts (see {@link ServerRuntime.creation}), and
   * constructs any other without rendering it, its inputs set once: the server writes HTML once and has no document to
   * append it to.
   */
  readonly createComponent: NonNullable<_ComponentRuntime['createComponent']>;
  /**
   * Registers nothing: the server removes no element.
   */
  readonly onLeave: NonNullable<_ComponentRuntime['onLeave']>;
  /**
   * Takes a resource created with an owner (see {@link ServerRuntime.resources}), started at once when its owner is
   * started, else kept until it is.
   */
  readonly resource: NonNullable<_ComponentRuntime['resource']>;
  /**
   * The resources of the page, in their order: once it is written, or failed, the runs still in progress are aborted.
   */
  readonly resources: _ServerResource[];
  /**
   * The resources of the page whose component was written with their value: once the page is rendered, the ones holding
   * a `key` write their value into its transfer state. A resource started without being waited for (by a component
   * written already) is among them only when it settled at once: otherwise the browser would start from a value the HTML
   * does not show. The ones of the content of a `@try` wait in its block until it is written (see
   * `ServerTryBlock.transferable`), so that a content replaced by the `@catch` transfers nothing; not the ones of a part
   * rendered later anyway (an asynchronous structural directive, a component waiting for its injector), which finds no
   * block: no component of the browser hydrates with them.
   */
  readonly transferable: _ServerResource[];
  /**
   * The resources of each owner not started, by owner. The ones created before it started: a component starts them before
   * its `onInit`, as a browser starts its effects, and the ones of an owner that never starts (a directive) never load.
   * The ones without params yet: started once the value of another resource of the component gives them.
   */
  readonly keptResources: Map<object, _ServerResource[]>;
  /**
   * What each component started waits for before writing its shadow root, by element: the runs of its resources still in
   * progress, collected from its start until its `onInit` returns, and again while it starts the resources another one
   * gave params to; `null` otherwise, a resource it creates then loading without being waited for.
   */
  readonly resourceWaits: Map<object, Array<PromiseLike<unknown>> | null>;
  /**
   * The innermost `@try` whose content renders, `undefined` outside any: a component waiting for its resources tells it
   * whether its template threw (see `_renderInTry`).
   */
  tryBlock: ServerTryBlock | undefined;
  /**
   * The events the components of the page listen to, collected while they render: the event contract of the page
   * records them.
   */
  readonly events: Set<string>;
  /**
   * The URLs of the modules the browser needs to hydrate the components of the page, collected while they render: the
   * head of the page preloads them. Not the ones of the content of a `@hydrate`, loaded once a trigger fires.
   */
  readonly modules: Set<string>;
  /**
   * The nonce of the `Content-Security-Policy` of the response, written on the script of the event contract and on the
   * `<style>` elements of the page, if any.
   */
  readonly nonce: string | undefined;
  /**
   * The inline styles of the tree whose elements are being written: the ones of the declarative shadow root rendering,
   * or the ones of the page around its root.
   */
  styles: ServerStyles;
  /**
   * The node the components being written are the children of (see `ServerElement.parentNode`): the document of the
   * page around its root, the shadow root rendering, or the component whose light DOM is being written.
   */
  parent: ServerParentNode;
  /**
   * The elements of the components of the page whose injector started, in their order: once the page is written, what
   * their providers and the ones of its document created is disposed of (see `disposeInjectors`), since the server
   * destroys no component.
   */
  readonly started: object[];
  /**
   * What renders the components created by the directive starting, `undefined` while none does.
   */
  creation?: ServerCreation | undefined;
  /**
   * Whether the page is over: written, failed or aborted. Its parts still waiting then render nothing once what they
   * wait for settles: no page would write them, and what their components and providers create after
   * `disposeInjectors` ran would never be disposed of.
   */
  ended: boolean;
  /**
   * Receives the element of the root component once it is created, before its injector starts: what a fixture of the
   * tests gives its providers through, `undefined` for any other page.
   */
  created?: (element: object) => void;
  /**
   * The parts of the page, for one `renderToStream` renders: `undefined` for any other, which waits for every resource.
   */
  stream?: ServerStream;
};
