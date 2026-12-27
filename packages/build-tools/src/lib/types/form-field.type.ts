import type { FormAttribute } from './form-attribute.type';

/**
 * What the types and the wrappers of an element the browser takes for a field of a form are written from.
 */
export type FormField = {
  /**
   * The attributes of a field (`disabled`, `name`, `form`) no input of the element has the name of, which it takes
   * without declaring them.
   */
  readonly attributes: readonly FormAttribute[];
  /**
   * The ones of them the class has a member named like, a private one included, a setter excepted: a framework assigning
   * to an element the properties it has would write over the member
   * (`form = this.hostDirectives.get(FormAssociatedDirective)`).
   */
  readonly members: readonly FormAttribute[];
};
