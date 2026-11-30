import type { TriggerList } from './trigger-list.type';

/**
 * An `IntersectionObserver` shared by the `visible` triggers observing with the same options, with what each element
 * it observes fires.
 */
export type VisibleWatch = {
  /**
   * The observer.
   */
  readonly observer: IntersectionObserver;
  /**
   * The options the observer was created with, `undefined` for the one of the triggers declaring none: the key it is
   * found by.
   */
  readonly options: IntersectionObserverInit | undefined;
  /**
   * The lists of triggers each element observed fires when it enters the viewport: the list itself for an element a
   * single one watches, an array from the second.
   */
  readonly watching: Map<Element, TriggerList | TriggerList[]>;
};
