import type { ComponentRef, CreateComponentOptionsWithOptionalTarget, CustomElement } from '@xaendar/core';
import type { Constructor } from '@xaendar/types';
import type { ServerElement } from '../dom/server-element/server-element';

/**
 * What renders the components a directive creates as it starts into the element it is applied to, whose start tag is not
 * written yet (see `ServerRuntime.creation`).
 */
export type ServerCreation = {
  /**
   * The element the directive is applied to, the target of the components rendered.
   */
  readonly element: ServerElement;
  /**
   * Renders a component into the element, given its class and the options of `createComponent`. It returns the reference
   * to the component, `undefined` when it is left to the browser.
   */
  readonly create: <Component extends CustomElement>(component: Constructor<Component>, options: CreateComponentOptionsWithOptionalTarget<Component>) => ComponentRef<Component> | undefined;
};
