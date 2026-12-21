import type { ComponentMetadata } from '@xaendar/compiler';
import type { ComponentUsage } from '@xaendar/language-core';

/**
 * A component of a project, as the analysis of the static components reads it.
 */
export type ComponentNode = {
  /**
   * The metadata of the component.
   */
  readonly metadata: ComponentMetadata;
  /**
   * The path of the module declaring it.
   */
  readonly file: string;
  /**
   * The path of its template, `undefined` for a customized built-in element without a template.
   */
  readonly templatePath: string | undefined;
  /**
   * The components its template renders.
   */
  readonly usages: readonly ComponentUsage[];
  /**
   * The modules its template imports a directive or another symbol (a function, a constant, an enum) from, besides the
   * components it renders: once its template is compiled for the browser, the bundle needs what they declare.
   */
  readonly imports: readonly string[];
  /**
   * What keeps it in the bundle of the browser, `undefined` while it is static.
   */
  logic: string | undefined;
  /**
   * Whether the browser may create it instead of adopting the HTML of the server: it then creates every component its
   * template renders too.
   */
  created: boolean;
};
