import { isSameSource } from '@xaendar/internals';
import type { ClassDecorator, Constructor, DecoratorMetadataContext, NoArgsVoidFunction } from '@xaendar/types';
import { INSTALL_HOST_DIRECTIVES, INTERNAL_APPLY_ATTRIBUTE_INPUTS, INTERNAL_EXTENDS, INTERNAL_HOST_DIRECTIVES, INTERNAL_HYDRATE, INTERNAL_RENDER, INTERNAL_SELECTOR, INTERNAL_SHADOW_ROOT } from '../../costants';
import { CustomElement } from '../../models/custom-element/custom-element';
import type { WebComponentMetadata } from '../../types/web-component/web-component-metadata.type';
import { WebComponentOptions } from '../../types/web-component/web-component-options.type';
import { DEV_MODE } from '../../utils/dev-mode/dev-mode.util';
import { applyHostCallbacks, describeInvalidHostDirective, hostDirectivesInstalled } from '../../utils/host-directive-hooks/host-directive-hooks.util';
import { _hasTemplate } from '../../utils/render-registry/render-registry.util';
import { SERVER } from '../../utils/server-flag/server-flag.util';

/**
 * Decorator that registers a class as a custom web component.
 *
 * Registers the component with the browser's Custom Elements registry under the given selector, once the class is
 * complete (its static fields, such as `observedAttributes`, included). The selector is also stored in the class
 * metadata so that the component can be queried by class (see `Query`). A selector another class already defines, the
 * one of another library or of another version of the same one, stays to it, with a warning in development: the class
 * is then used through a scope (see `createScope`).
 *
 * The custom directives listed in `hostDirectives` are applied to every instance of the component, and of the
 * components extending it, on the component element itself: they are reached through `hostDirectives` of the
 * component, and the inputs and outputs they expose are bindable from the templates using the component, as its own.
 * They are resolved when the class is registered, so a declaration that cannot be applied throws then, and each exposed
 * input gets an accessor on the prototype of the class, so that code outside the templates sets it as an input of the
 * component.
 *
 * With `extends`, the component is a customized built-in element: it is defined on the native element it extends, whose
 * class its own extends through `customElementOf`, and templates write it with the tag of that element and its selector
 * as `is` (`<button is="my-button">`). Safari does not support customized built-in elements: a page needing them there
 * loads a polyfill first, with `loadBuiltInElements` of `@xaendar/core/polyfills`.
 *
 * The form callbacks the browser calls on a form-associated element (`formResetCallback`, `formDisabledCallback`…) the
 * component does not declare are forwarded to the host directives declaring them, and a host directive declaring one
 * makes the component form-associated: the decorator sets the static `formAssociated` the browser reads, which a class
 * can also declare itself. A customized built-in element cannot be form-associated, which the registration rejects.
 *
 * @param options - Configuration object containing at least a `selector`
 *   (the custom element tag name) and a `templateUrl`.
 * @returns A class decorator applied to the web component class.
 * The inputs declaring `@Attribute` are written by the attributes of the element: the decorator adds
 * their names to the static `observedAttributes` of the class and gives it an `attributeChangedCallback` writing them,
 * which calls the one the class declares, if any.
 *
 * `shadowRoot` holds the options of the shadow root the template renders into, the ones of `attachShadow` but `mode`,
 * always `open`: `delegatesFocus`, `slotAssignment` and `serializable`. The server writes them on the declarative shadow
 * root of the component. A clone of the element renders its template into a shadow root of its own: `clonable` is not
 * an option.
 *
 * @throws When `shadowRoot` declares `clonable`. When the class is registered: a host directive cannot be applied, or a customized built-in element is
 *   form-associated, or declares `shadowRoot` without a template.
 *
 * @example
 * ```ts
 * \@WebComponent({ selector: 'my-button', templateUrl: './my-button.html' })
 * class MyButtonComponent extends CustomElement {}
 * ```
 *
 * @example
 * ```ts
 * \@WebComponent({
 *   selector: 'my-field',
 *   hostDirectives: [{ directive: TooltipDirective, properties: [{ name: 'text', alias: 'hint' }], events: ['opened'] }],
 *   templateUrl: './my-field.html'
 * })
 * class MyFieldComponent extends CustomElement {}
 * ```
 *
 * @example
 * ```ts
 * \@WebComponent({ selector: 'my-select', templateUrl: './my-select.html', shadowRoot: { delegatesFocus: true } })
 * class MySelectComponent extends CustomElement {}
 * ```
 *
 * @example
 * ```ts
 * \@WebComponent({ selector: 'copy-button', extends: 'button' })
 * class CopyButtonComponent extends customElementOf(HTMLButtonElement) {}
 * ```
 */
export function WebComponent<T extends CustomElement>(options: WebComponentOptions): ClassDecorator<T, object, WebComponentMetadata> {
  return function (klass: Constructor<T>, context: DecoratorMetadataContext<ClassDecoratorContext<Constructor<T>>, WebComponentMetadata>): void {
    const metadata = context.metadata;
    
    metadata[INTERNAL_SELECTOR] = options.selector;
    /*
      The metadata of a subclass inherits the one of its parent: the options deciding how the class itself is defined and
      rendered on the server are always written, so a subclass reads its own, as the compiler does, never its parent's
      (`ssr: { render: true }` undoing a `render: false`)
    */
    metadata[INTERNAL_EXTENDS] = options.extends;
    metadata[INTERNAL_HYDRATE] = options.ssr?.hydrate;
    metadata[INTERNAL_RENDER] = options.ssr?.render === false ? false : undefined;

    if (options.shadowRoot) {
      // The checks of the options run in development only: a mistake of the code, which the first run shows
      if (DEV_MODE && 'clonable' in options.shadowRoot) {
        throw new Error(`${options.selector} declares shadowRoot.clonable: a clone would hold a copy of the rendered shadow root, which the component could not tell from the one of the server. Remove it: a clone renders its template into a shadow root of its own`);
      }

      metadata[INTERNAL_SHADOW_ROOT] = options.shadowRoot;
    }

    if (options.hostDirectives?.length) {
      metadata[INTERNAL_HOST_DIRECTIVES] = options.hostDirectives;
      installHostDirectives(klass.name, options.hostDirectives);
    }

    /*
      Class decorators run before the static fields are initialized and the metadata is assigned to the class, while the
      registry reads `observedAttributes` when the class is defined: the class is registered by an initializer, which
      runs once both are set.
    */
    context.addInitializer(() => {
      // Before the definition: the browser reads the static formAssociated and the callbacks then
      const hostFormAssociated = applyHostCallbacks(klass);
      if (hostFormAssociated) {
        Object.defineProperty(klass, 'formAssociated', { configurable: true, value: true });
      }

      // A native control takes part in the forms by itself, and the browser gives a customized built-in no ElementInternals
      if (DEV_MODE && options.extends && (klass as { formAssociated?: unknown }).formAssociated === true) {
        throw new Error(`${klass.name} extends <${options.extends}> and is form-associated (a host directive declaring a form callback, or a static formAssociated): a customized built-in element cannot be, since attachInternals() throws for it. A native control (<input>, <select>, <textarea>, <button>) already takes part in the forms: use its value and setCustomValidity(), or make the component autonomous`);
      }

      // The static block of the compiled template, which registers the render (in the browser or on the server), has run by now
      if (DEV_MODE && options.extends && options.shadowRoot && !_hasTemplate(klass)) {
        throw new Error(`${klass.name} extends <${options.extends}> without a template and declares shadowRoot: the element has no shadow root, which only a templateUrl gives it`);
      }

      // The browser reads observedAttributes when the class is defined
      metadata[INTERNAL_APPLY_ATTRIBUTE_INPUTS]?.(klass);

      /*
        A class of another file holding the selector keeps it: two libraries, or two versions of one, declare it, and the
        application uses this one through a scope (see `createScope`). The class of the same file, evaluated again by the
        development server, is defined again: the registry of the server replaces it. Only that server marks the classes
        with their file, in the mode production too, so the bundle of the browser leaves the comparison out
      */
      const defined = customElements.get(options.selector);
      if (defined && defined !== klass && !((DEV_MODE || SERVER) && isSameSource(defined, klass))) {
        if (DEV_MODE) {
          console.warn(`<${options.selector}> is already defined by ${defined.name}: ${klass.name} is not defined globally, use it through a scope (createScope)`);
        }

        return;
      }

      // A customized built-in element is defined on the tag it extends, an autonomous one on its own
      options.extends ? customElements.define(options.selector, klass, { extends: options.extends }) : customElements.define(options.selector, klass);
    });
  };
}

/**
 * Installs what applies the host directives from the classes a component declares, each a `CustomDirective` holding the
 * static method installing it: an application declaring none never bundles that code.
 *
 * @param className - The name of the component class.
 * @param declarations - The host directives the component declares.
 * @throws In development, when none is a custom directive and no component installed it before: the resolution of the
 *   host directives, which says it of the first one that is not, would not run.
 */
function installHostDirectives(className: string, declarations: NonNullable<WebComponentOptions['hostDirectives']>): void {
  for (let i = 0; i < declarations.length; i++) {
    const declaration = declarations[i];
    const Directive = (typeof declaration === 'function' ? declaration : declaration.directive) as unknown as Partial<Record<typeof INSTALL_HOST_DIRECTIVES, NoArgsVoidFunction>>;
    Directive[INSTALL_HOST_DIRECTIVES]?.();
  }

  if (DEV_MODE && !hostDirectivesInstalled()) {
    const first = declarations[0];
    throw new Error(describeInvalidHostDirective(className, (typeof first === 'function' ? first : first.directive).name));
  }
}
