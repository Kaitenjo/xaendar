import type { _RenderElementTemplate, ElementScope } from '@xaendar/core';
import type { ServerBindings } from './server-bindings.type';

/**
 * An element whose start tag the server writes through the runtime (`_ssrStartTag`, `_ssrForeignElement`, `_ssrComponent`,
 * `_ssrIsland`, `_ssrClientComponent`): its tag and its bindings.
 *
 * N.B. Deliberate, to save allocations: a constant of the module of the template, written once by the compiler, instead
 * of the arrays and the descriptors the render code would create for every element it writes. Do not build it in the
 * render code.
 */
export type ServerElementConfig = ServerBindings & {
  /**
   * The tag name of the element.
   */
  readonly tagName: string;
  /**
   * The selector of the customized built-in element the element is (`<button is="copy-button">`), written as its first
   * attribute: left out for any other element.
   */
  readonly is?: string;
  /**
   * Whether a line feed follows the start tag (`<pre>`, `<textarea>`, `<listing>` of the HTML namespace), whose first
   * one the parser drops: `_ssrStartTag` writes it before the content a directive assigns to `innerHTML`. Left out for
   * any other element.
   */
  readonly leadingNewline?: true;
  /**
   * The scope the tag of a component names (`<legacy:acme-button>`), left out for any other element (see
   * `RenderElement.scope` of core).
   */
  readonly scope?: ElementScope;
  /**
   * The templates written among the children of the element of a component, the functions writing them, passed to the
   * component before it renders (see `_setContentTemplates` of core). Left out when there are none.
   */
  readonly templates?: readonly _RenderElementTemplate[];
  /**
   * Whether the template gives children to a foreign custom element (see `_ssrForeignElement`), which then writes them
   * instead of the content its class renders, or to an element applying custom directives, which then must not write its
   * content. Left out for any other element.
   */
  readonly children?: true;
};
