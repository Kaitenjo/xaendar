import type { CustomElementsManifestDocumented } from './custom-elements-manifest/custom-elements-manifest-documented.type';
import type { TextPlaces } from './text-places.type';

/**
 * An input of a component, as a tool showing the component reads it (see `createComponentDescriber`).
 */
export type ComponentInputDescription = CustomElementsManifestDocumented & {
  /**
   * The type of the values it accepts, as the source writes it. Absent for one a directive of a compiled library declares.
   */
  type?: string;
  /**
   * The kind of its values, `null` and `undefined` aside: `enum` for the ones `options` lists, `array` for the arrays and the
   * tuples, `object` for any not listed here.
   */
  kind: 'array' | 'boolean' | 'date' | 'enum' | 'function' | 'number' | 'object' | 'string';
  /**
   * Where an array or an object always holds text: a tool keeping the values as text, as in an address, would take the ones made
   * of digits for numbers.
   */
  texts?: TextPlaces;
  /**
   * Its values, for a union of literals.
   */
  options?: Array<boolean | number | string>;
  /**
   * Its value until it is assigned, as the source writes it.
   */
  default?: string;
  /**
   * Whether the component needs it.
   */
  required?: true;
  /**
   * The event telling its new value, for a model, which the component changes too (`valueChange`).
   */
  model?: string;
};
