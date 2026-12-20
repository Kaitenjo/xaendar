import type { InjectionNode } from './injection-node.type';

/**
 * How the nodes an injector out of the DOM is given to (see `provideOn`) reach it: each one holds the link of the
 * injector, which holds how many hold it. Disposing of the injector empties the link, so that every node holding it is
 * unlinked at once, without the injector keeping the nodes.
 */
export type InjectorLink = {
  /**
   * The injector, `null` once it is disposed of.
   */
  injector: InjectionNode | null;
  /**
   * How many nodes hold the link.
   */
  count: number;
};
