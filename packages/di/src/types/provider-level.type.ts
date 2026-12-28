import type { InspectedProvider } from './inspected-provider.type';

/**
 * The providers one level gives the nodes below it, as the devtools show them.
 */
export type ProviderLevel = {
  /**
   * What gives them: an element, an injector out of the DOM given to one (`provideOn`), or the root of the document.
   */
  readonly kind: 'element' | 'injector' | 'root';
  /**
   * The element, or the document for the root. For an injector out of the DOM, the element it is given to.
   */
  readonly node: Node;
  /**
   * The providers, in the order they are declared.
   */
  readonly providers: readonly InspectedProvider[];
};
