import type { Constructor, NoArgsFunction } from '@xaendar/types';
import { OWN_CREATION } from '../../costants';
import type { CustomDirective } from '../../models/custom-directive/custom-directive';
import { CustomElement } from '../../models/custom-element/custom-element';
import type { _Context } from '../../types/context.type';
import type { ComponentRef } from '../../types/create-component/component-ref.type';
import type { CreateComponentOptionsWithOptionalTarget } from '../../types/create-component/create-component-options-with-optional-target.type';
import type { CreateComponentOptions } from '../../types/create-component/create-component-options.type';
import { getActiveRuntime } from '../active-runtime/active-runtime.util';
import { _createComponent } from '../create-component/create-component.util';
import { DEV_MODE } from '../dev-mode/dev-mode.util';

/**
 * Creates a component and appends it to the target, binding its inputs and its events, applying directives to it and
 * appending the content to it, as a template does for the tag of the component: the inputs are set before the element is
 * mounted, so that its `onInit` reads them, the directives are applied and the content appended once it is. It mounts the
 * root of an application, a component from code that is not a component (a service, a plain module), or, with `owner`, a
 * component that a component or a directive creates.
 *
 * The value of an input is given by a getter, run in an effect: the input follows the signals the getter reads. A group of
 * inputs or of events with a `condition` is bound only while the condition holds, as an `@if` written in the tag: as soon
 * as it doesn't, its inputs go back to their default value and its events are no longer listened to. A directive with a
 * `condition` is applied while the condition holds, and a new instance of it each time the condition holds again.
 *
 * Without `owner` the component belongs to nothing: it lives until `destroy` of the returned reference, which removes it
 * and disposes its bindings. Removing its element with the DOM APIs suspends the component (see
 * `CustomElement.onDisconnect`), which resumes once inserted again; the effects binding its inputs go on until `destroy`.
 * The framework destroys it, with or without `owner`, as it removes the element around it (a branch of an `@if` left,
 * holding the target): its bindings are disposed then too.
 *
 * With `owner`, a component or a directive, the component is destroyed along with the owner (when the framework destroys
 * the component, see `onDestroy`, or disconnects the directive), right after the effects the owner created, or earlier by
 * `destroy`. It is suspended while the owner is, removed from the document with the DOM APIs, with the bindings of its
 * inputs and events: one created into a target outside the owner, as a toast in the body, is taken out of it, and put back
 * at its end once the owner resumes; one created while the owner is suspended (code resuming after an `await`) waits for
 * it too. Without `target` it is appended to the host element of the owner: the element of the component, or the element
 * the directive is applied to. A component can create it at any time: in the constructor, in a field initializer, or in
 * `onInit` before the first render; one created before the first connection is not created again when the component is
 * inserted again after the framework destroyed it: create it in `onInit`, which runs at each render.
 *
 * On the server it constructs the component without rendering it, unless a directive creates it in its `onInit`, into the
 * element it is applied to, a native one the template leaves empty: the component is then in the HTML, and in the browser
 * the same call adopts it in place of creating it. Its `content`, nodes the server does not have, is appended in the
 * browser. Neither the creation nor the destruction is tracked by an
 * effect it is called in.
 *
 * @example
 * ```ts
 * const app = createComponent(AppComponent, {
 *   target: document.body,
 *   properties: [{ user: () => session.user() }],
 *   events: [{ signedOut: () => app.destroy() }]
 * });
 *
 * // In a component or a directive
 * const toast = createComponent(ToastComponent, {
 *   owner: this,
 *   target: document.body,
 *   properties: [{ message: () => this.message() }, { condition: () => this.urgent(), level: () => 'error' }],
 *   events: [{ closed: () => toast.destroy() }],
 *   directives: [TooltipDirective],
 *   content: [icon]
 * });
 * ```
 *
 * @param component - The class of the component, decorated with `@WebComponent`, with its type arguments when it is
 *   generic: `PickerComponent<Row, number>`.
 * @param options - The target the component is appended to or its owner, the groups of its inputs and of its events, the
 *   directives applied to it and its content.
 * @returns The element of the component, along with the function destroying it.
 * @throws When the class is not decorated with `@WebComponent`, when the owner is destroyed, or is no component nor
 *   directive (an element whose constructor threw), when an input is bound by more than one group, when a name is not an
 *   input of the component nor one its host directives expose, when a required input of the component or of a directive
 *   is not bound by a group without condition, when a directive is not a custom directive, or when it is already a host
 *   directive of the component.
 */
export function createComponent<Component extends CustomElement, const Directives extends readonly CustomDirective[] = []>(component: Constructor<Component>, options: CreateComponentOptions<Component, Directives>): ComponentRef<Component> {
  const { owner } = options;
  let context: NoArgsFunction<_Context> | null = null;
  let actualOptions = options as CreateComponentOptionsWithOptionalTarget<Component, Directives> & { target: Element };
  if (owner) {
    // Told by the member it is about to call: the browser gives an `HTMLUnknownElement` for a component whose constructor threw
    if (!(OWN_CREATION in owner)) {
      throw new Error(DEV_MODE ? `createComponent(${component.name}, { owner }): the owner is no component nor directive. An element is a component once its class is defined and its constructor has run: when the constructor threw, the console shows its error` : 'createComponent: invalid owner');
    }

    context = owner[OWN_CREATION]();
    if (!options.target) {
      actualOptions = Object.assign({}, options, { target: owner instanceof CustomElement ? owner : owner.element });
    }
  }

  return (getActiveRuntime()?.createComponent ?? _createComponent)(context, component, actualOptions, owner);
}
