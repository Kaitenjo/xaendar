import type { Constructor } from '@xaendar/types';

/**
 * Returns the class of a component or of a directive, read from its prototype: a component that is a form
 * (`extends: 'form'`) gives in place of its `constructor` its field of that name, which the data may choose (see
 * `membersOf`, whose methods are bound to the form, so that it cannot give the class either).
 *
 * @param instance - The component or the directive.
 * @returns Its class.
 */
export function classOf(instance: object): Constructor {
  return (Object.getPrototypeOf(instance) as { readonly constructor: Constructor }).constructor;
}
