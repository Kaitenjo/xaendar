import type { Constructor, Dictionary } from '@xaendar/types';
import { INTERNAL_ALIAS_TO_ATTRIBUTE, INTERNAL_APPLY_ATTRIBUTE_INPUTS, INTERNAL_ATTRIBUTE_INPUTS, INTERNAL_BIND_HOST_ATTRIBUTES, INTERNAL_BIND_HOST_LISTENERS, INTERNAL_BIND_HOST_STYLING, INTERNAL_EVENTS, INTERNAL_EXTENDS, INTERNAL_HOST_ATTRIBUTES, INTERNAL_HOST_DIRECTIVES, INTERNAL_HOST_LISTENERS, INTERNAL_HYDRATE, INTERNAL_QUERIES, INTERNAL_RENDER, INTERNAL_REQUIRED_INPUTS, INTERNAL_SELECTOR, INTERNAL_SHADOW_ROOT } from '../../costants';
import type { CustomDirective } from '../../models/custom-directive/custom-directive';
import { HostAttributeBinding } from '../host/host-attribute-binding.type';
import type { HostBinder } from '../host/host-binder.type';
import type { HostListenerBinding } from '../host/host-listener-binding.type';
import type { HydrateTrigger } from '../hydrate-trigger.type';
import type { AttributeInput } from '../property/attribute-input.type';
import type { HostDirectiveOptions } from './host-directive-options.type';
import type { ShadowRootOptions } from './shadow-root-options.type';

/**
 * The metadata a Web Component Class stores through its decorators, as the ones of the host directives of a component and
 * the ones of the inputs of a class.
 */
export type WebComponentMetadata = {
  /**
   * The host directives the component declares through `hostDirectives` of `@WebComponent`.
   */
  [INTERNAL_HOST_DIRECTIVES]?: Array<Constructor<CustomDirective> | HostDirectiveOptions>,
  /**
   * The inputs declared by `@Property`, as a map from the name each is bound with, its alias when it has one, to the
   * name of its accessor.
   */
  [INTERNAL_ALIAS_TO_ATTRIBUTE]?: Dictionary<string, string>,
  /**
   * The names of the properties of the inputs declared by `@Property.required`, which the code creating the component
   * or applying the directive must bind.
   */
  [INTERNAL_REQUIRED_INPUTS]?: Set<string>,
  /**
   * The inputs the attributes of the element write, declared by `@Attribute`, by the name of the attribute.
   */
  [INTERNAL_ATTRIBUTE_INPUTS]?: Dictionary<string, AttributeInput>,
  /**
   * Gives the class of the component what writes its inputs from its attributes, set by `@Attribute`.
   */
  [INTERNAL_APPLY_ATTRIBUTE_INPUTS]?: (klass: object) => void,
  /**
   * The names of the events the class dispatches: the ones of its `@Event`s and the events of change of its `@Model`s,
   * which a component can expose for its host directives without creating their outputs and models.
   */
  [INTERNAL_EVENTS]?: Set<string>,
  /**
   * The names of the queries of the component, in development only.
   */
  [INTERNAL_QUERIES]?: readonly string[],
  /**
   * The selector the component is registered with through `@WebComponent`.
   */
  [INTERNAL_SELECTOR]: string,
  /**
   * The tag of the native element a customized built-in element extends, declared by `extends` of `@WebComponent`.
   */
  [INTERNAL_EXTENDS]?: keyof HTMLElementTagNameMap,
  /**
   * The options of the shadow root of the component, declared by `shadowRoot` of `@WebComponent`.
   */
  [INTERNAL_SHADOW_ROOT]?: ShadowRootOptions,
  /**
   * The attributes and the classes the class binds on its host element.
   */
  [INTERNAL_HOST_ATTRIBUTES]?: HostAttributeBinding[],
  /**
   * The events the class listens to on its host element.
   */
  [INTERNAL_HOST_LISTENERS]?: HostListenerBinding[],
  /**
   * Binds the attributes of {@link INTERNAL_HOST_ATTRIBUTES}: set by `@HostAttribute` for an attribute.
   */
  [INTERNAL_BIND_HOST_ATTRIBUTES]?: HostBinder,
  /**
   * Binds the classes, the style and the parts of {@link INTERNAL_HOST_ATTRIBUTES}: set by `@HostAttribute` for one of them.
   */
  [INTERNAL_BIND_HOST_STYLING]?: HostBinder,
  /**
   * Adds the listeners of {@link INTERNAL_HOST_LISTENERS}: set by `@HostListener`.
   */
  [INTERNAL_BIND_HOST_LISTENERS]?: HostBinder,
  /**
   * The trigger hydrating the elements of the component rendered on the server, declared by `ssr.hydrate` of
   * `@WebComponent`.
   */
  [INTERNAL_HYDRATE]?: HydrateTrigger,
  /**
   * `false` when the component renders only in the browser, declared by `ssr.render` of `@WebComponent`.
   */
  [INTERNAL_RENDER]?: false
};
