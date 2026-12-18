import type { _ComponentRuntime } from '@xaendar/core';
import type { ServerParentNode } from '../dom/types/server-parent-node.type';
import type { ServerStyles } from './server-styles.type';

/**
 * The runtime of a page rendered on the server.
 */
export type ServerRuntime = _ComponentRuntime & {
  /**
   * Constructs a component without rendering it, its inputs set once: the server writes HTML once and has no document
   * to append it to.
   */
  readonly createComponent: NonNullable<_ComponentRuntime['createComponent']>;
  /**
   * The events the components of the page listen to, collected while they render: the event contract of the page
   * records them.
   */
  readonly events: Set<string>;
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
   * Whether the page is over: written, failed or aborted. Its parts still waiting then render nothing once what they
   * wait for settles: no page would write them, and what their components and providers create after
   * `disposeInjectors` ran would never be disposed of.
   */
  ended: boolean;
};
