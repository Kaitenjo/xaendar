import type { InjectionNode } from './injection-node.type';

/**
 * How the nodes an injector out of the DOM is given to (see `provideOn`) reach it: each one holds the link of the
 * injector. Disposing of the injector empties the link, so that every node holding it is unlinked at once, without the
 * injector keeping the nodes. Which of them a lookup reads through is decided by the nodes it walks through (see
 * `findLinked` of `injector.utils`), never by a count of the nodes holding it, which a node removed or collected while
 * linked would leave wrong.
 */
export type InjectorLink = {
  /**
   * The injector, `null` once it is disposed of.
   */
  injector: InjectionNode | null;
};
