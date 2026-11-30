import type { Constructor } from '@xaendar/types';
import type { CustomDirective } from '../../models/custom-directive/custom-directive';
import type { StructuralDirective } from '../../models/structural-directive/structural-directive';

/**
 * A scope of elements and directives `createScope` creates: components and directives defined under names of their
 * own, which the templates use by naming the scope before the tag or the selector (`<legacy:acme-button>`,
 * `@@legacy:tooltip`), next to the ones defined globally under the same names. It lets an application use two
 * libraries, or two versions of one, declaring the same selector.
 */
export type ElementScope = {
  /**
   * The name the templates write before the tag or the selector.
   */
  readonly name: string;
  /**
   * The registry the components of the scope are defined in, which creates their elements.
   */
  readonly registry: CustomElementRegistry;
  /**
   * The directives of the scope, by the selector the templates apply them with: `undefined` for a scope without
   * directives.
   */
  readonly directives: ReadonlyMap<string, Constructor<CustomDirective | StructuralDirective>> | undefined;
};
