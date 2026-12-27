import type { ElementWrapperEvent } from './element-wrapper-event.type';
import type { ElementWrapperInput } from './element-wrapper-input.type';
import type { FormAttribute } from './form-attribute.type';

/**
 * What the wrappers of an element for the frameworks are written from.
 */
export type ElementWrapper = {
  /**
   * The tag of the element.
   */
  readonly selector: string;
  /**
   * The module of its class in the build.
   */
  readonly module: string;
  /**
   * The name its module exports the class as.
   */
  readonly exportName: string;
  /**
   * The type of the element in the declarations of the wrapper, which import its class as `_Element`: the wrapper may
   * have the name of the class.
   */
  readonly type: string;
  /**
   * The name of the wrapper, its tag in Pascal case: `UiCard` for `ui-card`.
   */
  readonly name: string;
  /**
   * The description of the class, as the text of a JSDoc, empty when it has none.
   */
  readonly doc: string;
  /**
   * The inputs.
   */
  readonly inputs: readonly ElementWrapperInput[];
  /**
   * The events, the ones of the models excepted.
   */
  readonly events: readonly ElementWrapperEvent[];
  /**
   * The model a form binds: `value`, else `checked`, absent when the element has neither.
   */
  readonly form?: ElementWrapperInput;
  /**
   * Whether a form clearing the element writes the initial value of the model in place of `null`: its type takes no
   * `null`. Absent when it takes it, and for a required model, which has no initial value.
   */
  readonly formInitial?: boolean;
  /**
   * The attributes the browser reads on a field of a form (see `collectFormFields`) that are no input of the element,
   * `disabled`, `name` and `form`: the wrapper gives them to the element. Absent when it is no such field.
   */
  readonly formAttributes?: readonly FormAttribute[];
};
