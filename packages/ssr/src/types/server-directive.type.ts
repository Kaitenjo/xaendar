import type { ElementScope } from '@xaendar/core';
import type { ServerAttribute } from './server-attribute.type';

/**
 * A custom directive the code rendering on the server applies to an element: the descriptor of the client, without the
 * events and the conditional bindings, since the server listens to nothing and binds the properties once.
 */
export type ServerDirective = {
  /**
   * The selector the directive is registered with, as the template writes it.
   */
  readonly selector: string;
  /**
   * The scope the selector names (`@@legacy:tooltip`), left out for any other directive (see
   * `RenderElementDirective.scope` of core).
   */
  readonly scope?: ElementScope;
  /**
   * The position of the directive among the ones of its element, as the client reads it (see `RenderElementDirective.order`
   * of core): left out for the first one.
   */
  readonly order?: number;
  /**
   * The properties of the directive, left out when it binds none.
   */
  readonly attributes?: readonly ServerAttribute[];
};
