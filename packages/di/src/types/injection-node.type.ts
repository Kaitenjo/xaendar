import type { INITIALIZED, STATE } from '../utils/injector/injector.utils';

/**
 * A node as the injector reads it: a node of the DOM, of the server DOM of `@xaendar/ssr`, or the root of the nodes no
 * document holds, with what the injector keeps in it.
 */
export type InjectionNode = Pick<Node, 'nodeType'> & Partial<Pick<Node, 'isConnected'>> & Partial<Pick<Element, 'customElementRegistry' | 'localName'>> & {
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
   * The values the providers of the node created (see `STATE` of `injector.utils`).
   */
  [STATE]?: unknown;
  /**
   * Whether the injector of the node started, calling its initializers (see `INITIALIZED` of `injector.utils`): `true`,
   * or the promise of its asynchronous initializers.
   */
  [INITIALIZED]?: true | Promise<void>;
};
