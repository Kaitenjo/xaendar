import type { Constructor } from '@xaendar/types';
import type { CustomDirective } from '../../models/custom-directive/custom-directive';
import type { CustomElement } from '../../models/custom-element/custom-element';
import type { StructuralDirective } from '../../models/structural-directive/structural-directive';

/**
 * What a scope `createScope` creates holds: its components and its directives, by the names the templates use them
 * with, which may differ from the selectors their classes declare.
 */
export type ElementScopeOptions = {
  /**
   * The components, by the tag name the templates write after the name of the scope (`'acme-button'` for
   * `<legacy:acme-button>`): a valid custom element name.
   */
  readonly elements?: Readonly<Record<string, Constructor<CustomElement>>>;
  /**
   * The custom and structural directives, by the selector the templates write after the name of the scope
   * (`tooltip` for `@@legacy:tooltip`).
   */
  readonly directives?: Readonly<Record<string, Constructor<CustomDirective | StructuralDirective>>>;
};
