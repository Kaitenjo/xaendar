import type { CustomDirective } from '../../models/custom-directive/custom-directive';
import type { CustomElement } from '../../models/custom-element/custom-element';
import type { CreateComponentOptionsWithOptionalTarget } from './create-component-options-with-optional-target.type';

/**
 * The options of `createComponent`: where the component is mounted, what owns it, the bindings of its inputs and of its
 * events, the directives applied to it and its content. Either a `target`, for a component living until `destroy` of the
 * reference returned, or an `owner`, the component or the directive the component lives and is destroyed with, whose host
 * element is the target when none is given.
 *
 * @template Component - The component to create.
 * @template Directives - The custom directives applied to the component, one per item of `directives`.
 */
export type CreateComponentOptions<Component extends CustomDirective | CustomElement, Directives extends readonly CustomDirective[] = CustomDirective[]> =
  CreateComponentOptionsWithOptionalTarget<Component, Directives> & ({
    /**
     * The element the component is appended to.
     */
    target: Element,
    owner?: undefined
  } | {
    /**
     * The component or the directive creating the component, which destroys it along with itself (see `onDestroy`) and
     * suspends its bindings while it is suspended (see `onDisconnect`). Appended elsewhere in the page, as a toast in the
     * body, the component finds the services of `@xaendar/di` its owner finds.
     */
    owner: CustomElement | CustomDirective,
    /**
     * The element the component is appended to: by default the host element of the owner, the element of the component
     * or the element the directive is applied to.
     */
    target?: Element
  });
