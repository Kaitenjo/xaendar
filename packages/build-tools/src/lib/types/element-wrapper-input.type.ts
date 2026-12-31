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
   * Whether it takes `true` and no empty text, alone or in a union (`boolean | 'mixed'`): a template may give it by its
   * name alone (`<ui-card closable>`), which the frameworks read as an empty text.
   */
  readonly boolean: boolean;
  /**
   * The event telling its value changed, for a model.
   */
  readonly change?: string;
};
