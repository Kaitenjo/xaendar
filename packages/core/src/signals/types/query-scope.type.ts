import type { CustomElement } from '../../models/custom-element/custom-element';

/**
 * Where a query looks for what it holds, which is what it observes too: the Shadow DOM of its component
 * (`ROOT_SCOPE`), the children of the element of its component, in the content passed to it (`CHILDREN_SCOPE`), or
 * the children of the element and their descendants (`DESCENDANTS_SCOPE`).
 *
 * N.B. Deliberate, to keep the bundles small: an object holding the functions looking there, which the definition of a
 * query refers to, instead of a name the runtime chooses them by, so that an application bundles only the places its
 * queries look into. Do not go back to a name.
 */
export type QueryScope = {
  /**
   * Observes what the queries of an element look into, with the observer every query looking there shares. An element,
   * or a shadow root, already observed stays observed once.
   */
  readonly observe: (element: CustomElement) => void;
  /**
   * Finds the elements matching a selector there, in document order.
   */
  readonly find: (element: CustomElement, selector: string) => Element[];
  /**
   * Finds the first of them without looking for the others, `null` when there is none. Left out for the children,
   * which no method of the DOM looks for alone.
   */
  readonly findFirst?: (element: CustomElement, selector: string) => Element | null;
};
