import type { CustomElement } from '@xaendar/core';
import type { ServerOutput } from './server-output.type';

/**
 * The compiled function rendering the template of a component on the server, invoked with the component bound as `this`:
 * it writes the HTML of the shadow root into the output.
 */
export type ServerRenderFunction = {
  (this: CustomElement, out: ServerOutput): void;
  /**
   * The events the template listens to, if any, which the event contract of the page records.
   */
  events?: readonly string[];
  /**
   * Set when the template names a scope before a tag (`<legacy:acme-button>`): the declarative shadow root it renders
   * has no registry, so that the browser gives its elements theirs (see `claimShadowRoot` of core).
   */
  scoped?: true;
};
