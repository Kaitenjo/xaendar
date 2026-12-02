import type { INITIALIZED, PROVIDERS, STATE } from '../utils/injector/injector.utils';
import type { GivenProvider } from './given-provider.type';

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
   * The providers the node received one by one (see `PROVIDERS` of `injector.utils`).
   */
  [PROVIDERS]?: readonly GivenProvider[];
  /**
   * How many of the initializers of the node ran (see `INITIALIZED` of `injector.utils`).
   */
  [INITIALIZED]?: number;
};
