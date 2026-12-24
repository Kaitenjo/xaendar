import type { ElementWrapperEvent } from './element-wrapper-event.type';

/**
 * An input of an element, as its wrappers for the frameworks take it, by the name of the property of the element.
 */
export type ElementWrapperInput = ElementWrapperEvent & {
  /**
   * Whether it must be given.
   */
  readonly required: boolean;
  /**
   * Whether it holds a boolean, which a template may give by its name alone (`<ui-card closable>`).
   */
  readonly boolean: boolean;
  /**
   * The event telling its value changed, for a model.
   */
  readonly change?: string;
};
