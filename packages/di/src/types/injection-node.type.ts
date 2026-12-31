import type { DEFERRED, DEFINITION, INITIALIZED, LINK, LINKED, OWNER, STATE } from '../utils/injector/injector.utils';
import type { InjectorLink } from './injector-link.type';

/**
 * A node as the injector reads it: a node of the DOM, of the server DOM of `@xaendar/ssr`, the root of the nodes no
 * document holds, or an injector out of the DOM (see `createInjector`), with what the injector keeps in it.
 */
export type InjectionNode = Pick<Node, 'nodeType'> & Partial<Pick<Node, 'isConnected'>> & Partial<Pick<Element, 'customElementRegistry' | 'localName' | 'shadowRoot'>> & {
  /**
   * The parent of the node, `null` at the top of a tree.
   */
  readonly parentNode: InjectionNode | null;
  /**
   * The document holding the node, `null` for a document.
   */
  readonly ownerDocument?: InjectionNode | null;
  /**
   * The element a shadow root is attached to.
   */
  readonly host?: InjectionNode | null;
  /**
   * The node the lookups go on from in place of its parent, for a dialog of `openDialog`, the holder of a `@@portal`
   * and a component `createComponent` appends out of its owner (see `OWNER` of `injector.utils`).
   */
  readonly [OWNER]?: InjectionNode;
  /**
   * The values the providers of the node created (see `STATE` of `injector.utils`).
   */
  [STATE]?: unknown;
  /**
   * Whether the injector of the node started, calling its initializers, and whether they are over (see `INITIALIZED` of
   * `injector.utils`).
   */
  [INITIALIZED]?: boolean | Promise<boolean | undefined>;
  /**
   * The connection of an element waiting for its injectors, not forwarded yet to its class (see `DEFERRED` of
   * `injector.utils`).
   */
  [DEFERRED]?: Promise<void>;
  /**
   * What the node goes on after while an ancestor is not defined (see `DEFINITION` of `injector.utils`).
   */
  [DEFINITION]?: PromiseWithResolvers<void> | undefined;
  /**
   * The link of the injector out of the DOM given to the node (see `LINKED` of `injector.utils`).
   */
  [LINKED]?: InjectorLink;
  /**
   * For an injector out of the DOM, the link the nodes it is given to hold (see `LINK` of `injector.utils`).
   */
  [LINK]?: InjectorLink;
};
