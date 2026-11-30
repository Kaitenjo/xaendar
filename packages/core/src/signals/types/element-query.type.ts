import type { CustomElement } from '../../models/custom-element/custom-element';
import type { QueryDefinition } from './query-definition.type';

/**
 * A query of an instance of a component: the `Signal.State` holding its value, which its element starts each time it
 * is inserted into the DOM, right after the render, and stops each time it is removed from it (see
 * `createQuerySignal`).
 *
 * @template Value - The type of the queried value.
 */
export type ElementQuery<Value = unknown> = Signal.State<Value> & {
  /**
   * The component whose DOM is queried.
   */
  readonly element: CustomElement;
  /**
   * What the query looks for, shared by every instance of the component.
   */
  readonly definition: QueryDefinition;
  /**
   * Whether the query is started: it is told the changes of what it observes only meanwhile.
   */
  active: boolean;
  /**
   * Starts the query: what it looks into is observed, and its value read.
   */
  connect(): void;
  /**
   * Stops the query, which keeps its value.
   */
  disconnect(): void;
  /**
   * Reads the value of the query again.
   */
  update(): void;
};
