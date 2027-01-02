import { _applyHostAttributes, _CLIENT_ATTRIBUTE, _COMPONENT, _CREATED_ATTRIBUTE, _createStylingState, _DEV_MODE, _DIRECTIVE_ORDER, _elementScope, _getComponentRuntime, _HYDRATE_ATTRIBUTE, _mergeAttributes, _resolveDirective, _resolveHostDirectives, _SCOPE_ATTRIBUTE, _selectBranch, _SERVER_INPUTS_ATTRIBUTE, _SERVER_STYLE_ATTRIBUTE, _SET_DIRECTIVE_ELEMENT, _setContentTemplates, _setCreatedInputs, _setExposedInput, _setExpressionExposedInput, _setExpressionInput, _setInput, _stringifyState, _SUBMIT_ATTRIBUTE, CustomDirective, CustomElement, type _Context, type ComponentRef, type CreateComponentOptionsWithOptionalTarget, type ElementScope, type WebComponentOptions } from '@xaendar/core';
import { escapeAttribute, isVoidElement } from '@xaendar/internals';
import type { Constructor, Dictionary, Function } from '@xaendar/types';
import { ServerElement } from '../../dom/server-element/server-element';
import { constructInRegistry, type ServerHTMLElement } from '../../dom/server-html-element/server-html-element';
import type { ServerParentNode } from '../../dom/types/server-parent-node.type';
import type { ServerShadowRoot } from '../../dom/types/server-shadow-root.type';
import type { ClientComponentOptions } from '../../types/client-component-options.type';
import type { ServerAttribute } from '../../types/server-attribute.type';
import type { ServerBindings } from '../../types/server-bindings.type';
import type { ServerCreation } from '../../types/server-creation.type';
import type { ServerDirective } from '../../types/server-directive.type';
import type { ServerElementConfig } from '../../types/server-element-config.type';
import type { ServerOutput } from '../../types/server-output.type';
import type { ServerRenderDefinition } from '../../types/server-render-definition.type';
import type { ServerRuntime } from '../../types/server-runtime.type';
import type { ServerStyles } from '../../types/server-styles.type';
import { abandonOutput, renderLater } from '../abandon-output/abandon-output.util';
import { writeNonceAttribute } from '../escape/escape.util';
import { startInjector } from '../injector-start/injector-start.util';
import { _getServerRender } from '../server-render-registry/server-render-registry.util';
import { _endResourceWaits, _renderInTree, _runOnServer, _startResources } from '../server-runtime/server-runtime.util';
import { addStyleRule, toStyleAttribute, writeShadowStyles } from '../server-styles/server-styles.util';
import { _renderInTry } from '../ssr-try/ssr-try.util';

/**
 * The key of the method of a foreign custom element giving the class of the custom element it renders on the server (see
 * {@link _ssrForeignElement}).
 *
 * N.B. A key of the global symbol registry, so that a library (`@xaendar/router`) declares the method without depending
 * on `@xaendar/ssr`: never change it.
 */
export const SERVER_CONTENT = Symbol.for('xaendar.serverContent');

/**
 * Writes the start tag of an element with its bindings, applied as the client applies them: the attributes and the
 * classes in order, through the setters of the client, then the ones of the branches the conditional bindings select.
 * Then the custom directives are applied, the ones of the element first, then the ones of the selected branches: each
 * one is constructed, its properties are set, `onInit` runs and the attributes and the classes of its `@HostAttribute`
 * are written. Its effects do not run, its events are not listened to and `onDestroy` never runs: the browser applies
 * it again. The content a directive assigns to `innerHTML` is written right after the start tag, as it is, after the
 * line feed of an element whose first one the parser drops (`leadingNewline`): the children of the template follow it,
 * so an element whose content a directive assigns has none. So are the components a directive creates into the element
 * in its `onInit` (see {@link renderCreated}), unless a directive assigns `innerHTML`, which replaces them.
 *
 * The element gets the node it is written into as its `parentNode` (see `ServerRuntime.parent`), as a component does,
 * so that the code of its directives finds its ancestors as in the browser, where the element is in the tree before its
 * directives are applied.
 *
 * @param out - The output.
 * @param context - The runtime context of the element.
 * @param config - The element, a constant of the module of the template: its tag name, its attributes and its classes,
 *   its conditional bindings and its custom directives.
 * @throws When no custom directive is registered for the selector of a directive.
 */
export function _ssrStartTag(out: ServerOutput, context: _Context, config: ServerElementConfig): void {
  writeElement(out, context, config, undefined, undefined, true);
}

/**
 * Writes the start tag of an element (see {@link _ssrStartTag}), of a custom element of a scope written without its
 * class, holding the name of its scope, or of an interactive component a static one renders, written without its class,
 * holding its inputs in `data-xd-inputs` (see {@link _ssrIsland}).
 *
 * @param out - The output.
 * @param context - The runtime context of the element.
 * @param config - The element.
 * @param scope - The scope the custom element is created in by the browser, `undefined` for the global registry.
 * @param inputs - Collects the inputs bound to an island, written into `data-xd-inputs`; `undefined` for any other
 *   element.
 * @param withDirectives - Whether its custom directives are applied.
 * @param foreign - The element of its class, for a foreign element rendering its content (see
 *   {@link _ssrForeignElement}), beside which no directive creates a component; an element of the server DOM by default.
 * @throws When no custom directive is registered for the selector of a directive, or when a value of an input of an
 *   island cannot be written into the HTML.
 */
function writeElement(out: ServerOutput, context: _Context, config: ServerElementConfig, scope: ElementScope | undefined, inputs: Dictionary<string, unknown> | undefined, withDirectives: boolean, foreign?: ServerElement): void {
  const { tagName } = config;
  const element = foreign ?? createServerElement(tagName, config.is);
  element.parentNode = (_getComponentRuntime() as Partial<ServerRuntime>).parent ?? null;
  // The browser creates it in the registry of its scope only when the element names it, as for a component rendered here
  if (scope) {
    element.setAttribute(_SCOPE_ATTRIBUTE, scope.name);
  }

  prepareStyling(element as unknown as Element);
  // The directives of the selected branches, applied once every binding of the element is, as the client does
  const branchDirectives = new Array<readonly ServerDirective[]>();
  applyBindings(element as unknown as Element, context, config, branchDirectives, inputs);
  if (inputs) {
    element.setAttribute(_SERVER_INPUTS_ATTRIBUTE, _stringifyState(inputs, `<${tagName}>`));
  }

  const created = new Array<ServerOutput>();
  if (withDirectives && (config.directives || branchDirectives.length)) {
    try {
      applyTemplateDirectives(element as unknown as Element, context, config, branchDirectives, foreign || isVoidElement(tagName) ? undefined : toCreation(element, config, created));
    } catch (error) {
      created.forEach(abandonOutput);
      throw error;
    }
  }

  out.push(writeStartTag(tagName, element as unknown as Element));
  // The line feed the parser drops goes before the content, as the browser keeps the first one of the content
  if (config.leadingNewline) {
    out.push('\n');
  }

  if (element.innerHTML !== undefined) {
    out.push(element.innerHTML);
    created.forEach(abandonOutput);
    return;
  }

  for (let i = 0; i < created.length; i++) {
    for (let j = 0; j < created[i].length; j++) {
      out.push(created[i][j]);
    }
  }
}

/**
 * Returns what renders the components the directives of an element create into it (see `ServerRuntime.creation`). Beside
 * the children the template gives the element, which the hydration adopts in their place, they are left to the browser:
 * in development a warning tells it.
 *
 * @param element - The element.
 * @param config - The element, as the template describes it.
 * @param created - Receives the output of each component, in their order.
 * @returns What renders the components.
 */
function toCreation(element: ServerElement, { tagName, children }: ServerElementConfig, created: ServerOutput[]): ServerCreation {
  return {
    element,
    create: (Component, options) => {
      if (_DEV_MODE && children) {
        console.warn(`Xaendar: a directive of <${tagName}> creates <${customElements.getName(Component)}> in it, and the template gives it children too: the component is not in the page of the server, the browser alone creates it. Leave the element empty in the template, or create the component in another one`);
      }

      return children ? undefined : renderCreated(created, element, Component, options);
    }
  };
}

/**
 * Renders a component a directive creates with `createComponent` into the element it is applied to, as its start tag is
 * about to be written: as the component of a template, its inputs set once and its directives applied, marked with
 * `_CREATED_ATTRIBUTE`, for the `createComponent` of the browser to adopt it. A component rendering only in the browser
 * is written empty, none of its code running: the element of its reference is a plain one of the server DOM. The nodes of
 * `content` are left to the browser, and so are a component whose class does not render on the server and one of a scope:
 * the shadow root holding it, whose start tag is written already, would give it the global registry.
 *
 * @param created - Receives the output of the component, which the destruction of the component takes out.
 * @param parent - The element.
 * @param Component - The class of the component.
 * @param options - The options of `createComponent`.
 * @returns The reference to the component, `undefined` when it is left to the browser.
 */
function renderCreated<Component extends CustomElement>(created: ServerOutput[], parent: ServerElement, Component: Constructor<Component>, options: CreateComponentOptionsWithOptionalTarget<Component>): ComponentRef<Component> | undefined {
  const { directives } = options;
  const name = options.scope ? null : customElements.getName(Component);
  const definition = _getServerRender(Component);
  const extended = _getExtendedTagName(Component);
  const clientOnly = _isClientComponent(Component);
  if (!name || (!definition && extended === undefined && !clientOnly)) {
    return undefined;
  }

  const tagName = extended ?? name;
  const is = extended === undefined ? undefined : name;
  const submits = collectCreatedEvents(options);
  const mark = (element: Element): void => {
    element.setAttribute(_CREATED_ATTRIBUTE, '');
    if (submits) {
      element.setAttribute(_SUBMIT_ATTRIBUTE, '');
    }
  };
  let element!: Component;
  const output = renderLater([], out => _renderInTree((_getComponentRuntime() as Partial<ServerRuntime>).styles, parent as unknown as ServerHTMLElement, () => {
    if (clientOnly) {
      element = createServerElement(tagName, is) as unknown as Component;
      mark(element);
      writeClientComponent(out, tagName, element, undefined, getSsrMetadata(Component)?.hydrate);
    } else {
      element = _renderComponent(out, tagName, is, Component, definition, bound => {
        mark(bound);
        _setCreatedInputs(bound, Component, options.properties);
        return undefined;
      }, undefined, directives && (rendered => applyCreatedDirectives(rendered, directives)));
    }

    if (!isVoidElement(tagName)) {
      out.push(`</${tagName}>`);
    }
  }));
  created.push(output);
  return {
    element,
    destroy: () => {
      const index = created.indexOf(output);
      if (index >= 0) {
        created.splice(index, 1);
        abandonOutput(output);
      }
    }
  };
}

/**
 * Adds to the events of the page the native ones and the outputs `createComponent` listens to on a component, for itself
 * and for the directives it applies, as the ones of a template: the event contract records them before the hydration.
 *
 * @param options - The options of `createComponent`.
 * @returns `true` when it listens to `submit` (see {@link collectHostListeners}).
 */
function collectCreatedEvents({ events, directives }: Pick<CreateComponentOptionsWithOptionalTarget<CustomElement>, 'directives' | 'events'>): boolean {
  const pageEvents = (_getComponentRuntime() as Partial<ServerRuntime>).events;
  const groups: object[] = [...events ?? []];
  for (const entry of directives ?? []) {
    if (typeof entry !== 'function') {
      groups.push(...entry.events ?? []);
    }
  }

  let submits = false;
  for (const group of groups) {
    for (const name of Object.keys(group)) {
      // The condition of the group, which no event is named as
      if (name !== 'condition') {
        pageEvents?.add(name);
        submits ||= name === 'submit';
      }
    }
  }

  return submits;
}

/**
 * Writes the start tag of a foreign custom element, one the application declares in the `customElements` of its
 * `xaendar.json`, as {@link _ssrStartTag} does, and the content its class renders on the server, if it declares any:
 * when its prototype has a method under {@link SERVER_CONTENT} and the template gives it no children, the element is
 * constructed from its class, in the tree (see `ServerRuntime.parent`), its bindings and its directives applied, then the
 * method gives the class of the custom element to render as its only child, which is rendered as the root of a page is
 * (see {@link _writeComponentElement}), in its light DOM, the element being its parent: the code of the child, and of the
 * elements it renders, find the element among their ancestors, as `@xaendar/di` does. The child is written without
 * `data-xd-inputs`: in the browser it waits for the element holding it to start its hydration
 * (`Symbol.for('xaendar.hydrate')` of core), as `<xd-router-outlet>` of `@xaendar/router` does once the router started.
 *
 * Only the constructor of the element and the method run: never its `connectedCallback`, nor the initializers of its
 * providers. The children a template gives the element are written instead of its content, since the browser would
 * remove the child the element did not render.
 *
 * @param out - The output.
 * @param context - The runtime context of the element.
 * @param config - The element, a constant of the module of the template: its tag name, its bindings, its directives and
 *   whether the template gives it children.
 * @throws When no custom directive is registered for the selector of a directive, or when the code of the child throws.
 */
export function _ssrForeignElement(out: ServerOutput, context: _Context, config: ServerElementConfig): void {
  const Foreign = customElements.get(config.is ?? config.tagName) as (new () => ServerElement) | undefined;
  const content = (Foreign?.prototype as Partial<Record<typeof SERVER_CONTENT, unknown>> | undefined)?.[SERVER_CONTENT];
  if (typeof content !== 'function' || config.children) {
    writeElement(out, context, config, undefined, undefined, true);
    return;
  }

  const element = new Foreign!();
  const runtime = _getComponentRuntime() as Partial<ServerRuntime>;
  element.parentNode = runtime.parent ?? null;
  writeElement(out, context, config, undefined, undefined, true, element);
  const Child = (content as () => unknown).call(element) as Constructor<CustomElement> | null | undefined;
  const tagName = Child && customElements.getName(Child);
  if (tagName) {
    _renderInTree(runtime.styles, element as unknown as ServerHTMLElement, () => {
      const extended = _getExtendedTagName(Child!);
      _writeComponentElement(out, extended ?? tagName, extended === undefined ? undefined : tagName, Child!, _getServerRender(Child!), _isClientComponent(Child!), undefined, NO_INPUTS);
    });
  }
}

/**
 * Writes the element of a component as the root of a page: rendered (see {@link _renderComponent}), written empty for a
 * component rendering only in the browser (see {@link _writeClientRoot}), or as its start tag alone for a custom element
 * without a class rendering on the server (a custom element of another library), then its end tag, unless it is a void
 * element.
 *
 * @param out - The output.
 * @param tagName - The tag name of the element, the one it extends for a customized built-in element.
 * @param is - The selector of a customized built-in element, `undefined` for an autonomous one.
 * @param Component - The class of the component.
 * @param definition - What the server renders the component with, if any.
 * @param clientOnly - Whether the component renders only in the browser.
 * @param serializedInputs - The inputs, serialized, written into `data-xd-inputs`, if any.
 * @param bind - Binds the component before `onInit` runs (see {@link _renderComponent}).
 */
export function _writeComponentElement<Component extends CustomElement>(out: ServerOutput, tagName: string, is: string | undefined, Component: Constructor<Component>, definition: ServerRenderDefinition | undefined, clientOnly: boolean, serializedInputs: string | undefined, bind: Function<[element: Component], string | undefined>): void {
  if (clientOnly) {
    _writeClientRoot(out, tagName, is, Component, serializedInputs);
  } else if (definition || is !== undefined) {
    _renderComponent<Component>(out, tagName, is, Component, definition, bind);
  } else {
    out.push(`<${tagName}>`);
  }

  // A void element, such as the `input` a customized built-in element extends, has no end tag
  if (!isVoidElement(tagName)) {
    out.push(`</${tagName}>`);
  }
}

/**
 * Binds no input of a component written by {@link _ssrForeignElement}: the browser renders its element alone.
 *
 * @returns No inputs to write.
 */
function NO_INPUTS(): undefined {
  return undefined;
}

/**
 * Writes the start tag and the shadow root of a component (see {@link _renderComponent}), its bindings applied as the
 * client applies them: an input is set, any other attribute written. The code calling it writes the light DOM and the
 * end tag. A custom element without a class rendering on the server, such as one imported with `@import lazy` or one
 * of a library compiled only for the browser, is written as an element without shadow root, which the browser renders
 * once its class is defined. A customized built-in element (`<button is="copy-button">`) is found by its `is`.
 *
 * @param out - The output.
 * @param context - The runtime context of the element.
 * @param config - The element, a constant of the module of the template: its tag name, its attributes and its classes,
 *   and its conditional bindings.
 * @returns The element of the component, `undefined` when it is written as an element without shadow root: the parent
 *   of the components of its light DOM (see `_ssrEnterLightDom`).
 */
export function _ssrComponent(out: ServerOutput, context: _Context, config: ServerElementConfig): CustomElement | undefined {
  return renderOrWriteComponent(out, context, config, false, (element, directives) => {
    prepareStyling(element);
    applyBindings(element, context, config, directives);
    // Passed like the inputs, before the component renders, as the client passes them before connecting it
    if (config.templates) {
      _setContentTemplates(element, context, config.templates);
    }

    return undefined;
  });
}

/**
 * Writes an interactive component a static one renders (see {@link _ssrComponent}): no template sets its inputs in the
 * browser, since the static component is not there, so the ones bound here are written into its `data-xd-inputs`
 * attribute, by the name of their property, which tells the browser to hydrate it by itself.
 *
 * @param out - The output.
 * @param context - The runtime context of the element.
 * @param config - The element, a constant of the module of the template: its tag name, its attributes and its classes,
 *   and its conditional bindings.
 * @returns The element of the component, `undefined` when it is written as an element without shadow root: the parent
 *   of the components of its light DOM (see `_ssrEnterLightDom`).
 * @throws When a value of an input cannot be written into the HTML.
 */
export function _ssrIsland(out: ServerOutput, context: _Context, config: ServerElementConfig): CustomElement | undefined {
  // The browser hydrates an island by itself, from its inputs: no template of the static one is there to render
  if (config.templates) {
    throw new Error(`<${config.tagName}> is an interactive component a static one renders, which hydrates by itself in the browser: it cannot receive templates as content`);
  }

  return renderOrWriteComponent(out, context, config, true, (element, directives) => {
    const inputs: Dictionary<string, unknown> = {};
    prepareStyling(element);
    applyBindings(element, context, config, directives, inputs);
    return _stringifyState(inputs, `<${config.tagName}>`);
  });
}

/**
 * Writes the start tag of a component rendering only in the browser, declaring `ssr: { render: false }`: no code of the
 * component runs, and its class may not be there, since the server does not evaluate its module for the templates
 * rendering it. Its attributes are written, its inputs are not: the template rendering it sets them in the browser, and
 * a static one writes them into `data-xd-inputs`, reading only there their expressions. The code calling it writes the
 * light DOM and the end tag.
 *
 * @param out - The output.
 * @param context - The runtime context of the element.
 * @param config - The element, a constant of the module of the template: its tag name, its attributes and its classes,
 *   and its conditional bindings.
 * @param options - What the compiler knows of the component, a constant of the module of the template.
 * @throws When a value of an input cannot be written into the HTML.
 */
export function _ssrClientComponent(out: ServerOutput, context: _Context, config: ServerElementConfig, options: ClientComponentOptions): void {
  const { tagName } = config;
  const element = createServerElement(tagName, config.is);
  const scope = _elementScope(context, tagName, config.scope);
  if (scope) {
    element.setAttribute(_SCOPE_ATTRIBUTE, scope.name);
  }

  const inputs: Dictionary<string, unknown> = {};
  applyClientBindings(element as unknown as Element, context, config, options, inputs);
  writeClientComponent(out, tagName, element as unknown as Element, options.island ? _stringifyState(inputs, `<${tagName}>`) : undefined, options.hydrate);
}

/**
 * Writes the root of a page rendering only in the browser (see {@link _ssrClientComponent}): the browser sets its inputs
 * from `data-xd-inputs`, as for any root.
 *
 * @param out - The output.
 * @param tagName - The tag name of the component, the one it extends for a customized built-in element.
 * @param is - The selector of a customized built-in element, `undefined` for an autonomous one.
 * @param Component - The class of the component.
 * @param serializedInputs - The inputs, serialized, if any.
 */
export function _writeClientRoot(out: ServerOutput, tagName: string, is: string | undefined, Component: Constructor<CustomElement>, serializedInputs: string | undefined): void {
  writeClientComponent(out, tagName, createServerElement(tagName, is) as unknown as Element, serializedInputs, getSsrMetadata(Component)?.hydrate);
}

/**
 * Returns the tag of the native element a component extends, declared by `extends` of its `@WebComponent`.
 *
 * @param Component - The class of the component.
 * @returns The tag, `undefined` for an autonomous custom element.
 */
export function _getExtendedTagName(Component: Constructor<CustomElement>): string | undefined {
  return (Component as unknown as Record<symbol, Pick<WebComponentOptions, 'extends'> | undefined>)[Symbol.for('Symbol.metadata')]?.extends;
}

/**
 * Tells whether a component renders only in the browser.
 *
 * @param Component - The class of the component.
 * @returns `true` when it declares `ssr: { render: false }`.
 */
export function _isClientComponent(Component: Constructor<CustomElement>): boolean {
  return getSsrMetadata(Component)?.render === false;
}

/**
 * Writes the start tag of a component rendering only in the browser, with the attributes telling the browser to wait
 * before rendering it.
 *
 * @param out - The output.
 * @param tagName - The tag name of the component.
 * @param element - The element, holding its other attributes.
 * @param serializedInputs - The inputs to write into `data-xd-inputs`, serialized, if any.
 * @param hydrate - The trigger of the component, if any.
 */
function writeClientComponent(out: ServerOutput, tagName: string, element: Element, serializedInputs: string | undefined, hydrate: string | undefined): void {
  element.setAttribute(_CLIENT_ATTRIBUTE, '');
  if (hydrate && hydrate !== 'load') {
    element.setAttribute(_HYDRATE_ATTRIBUTE, hydrate);
  }

  if (serializedInputs !== undefined) {
    element.setAttribute(_SERVER_INPUTS_ATTRIBUTE, serializedInputs);
  }

  out.push(writeStartTag(tagName, element));
}

/**
 * Creates the element whose start tag is written, holding the `is` attribute of a customized built-in element first.
 *
 * @param tagName - The tag name of the element.
 * @param is - The selector of the customized built-in element the element is, `undefined` for any other element.
 * @returns The element.
 */
function createServerElement(tagName: string, is: string | undefined): ServerElement {
  const element = new ServerElement();
  element.localName = tagName;
  if (is !== undefined) {
    element.setAttribute('is', is);
  }

  return element;
}

/**
 * Returns what the `@WebComponent` of a class stores about the rendering on the server.
 *
 * @param Component - The class of the component.
 * @returns The metadata of the class, if any.
 */
function getSsrMetadata(Component: Constructor<CustomElement>): WebComponentOptions['ssr'] {
  return (Component as unknown as Record<symbol, WebComponentOptions['ssr']>)[Symbol.for('Symbol.metadata')];
}

/**
 * Renders a component, or writes the start tag of a custom element without a class rendering on the server. A
 * customized built-in element without a template renders without one.
 *
 * @param out - The output.
 * @param context - The runtime context of the element.
 * @param config - The element: its tag name, the selector of a customized built-in element and its bindings.
 * @param island - Whether the component is an interactive one a static one renders (see {@link _ssrIsland}).
 * @param bind - Binds the component (see {@link _renderComponent}), collecting the custom directives of the branches its
 *   conditional bindings select.
 * @returns The element of the component, `undefined` when it is written as an element without shadow root.
 */
function renderOrWriteComponent(out: ServerOutput, context: _Context, config: ServerElementConfig, island: boolean, bind: Function<[element: CustomElement, directives: Array<readonly ServerDirective[]>], string | undefined>): CustomElement | undefined {
  const { tagName, is } = config;
  // A component of a scope is found in its registry, as the browser creates it (see `_elementScope`)
  const scope = is === undefined ? _elementScope(context, tagName, config.scope) : undefined;
  const Component = (scope?.registry ?? customElements).get(is ?? tagName) as Constructor<CustomElement> | undefined;
  const definition = Component && _getServerRender(Component);
  if (!Component || (!definition && is === undefined)) {
    /*
      Without its class still the element of its scope, and, for an island, the inputs no template sets in the browser.
      Its directives find the component in the browser alone: applied to an element which is not it, one working on the
      component (`@@formField`) would throw
    */
    writeElement(out, context, config, scope, island ? {} : undefined, false);
    return undefined;
  }

  const branchDirectives = new Array<readonly ServerDirective[]>();
  return _renderComponent(out, tagName, is, Component, definition, element => bind(element, branchDirectives), scope, element => applyTemplateDirectives(element, context, config, branchDirectives));
}

/**
 * Renders a component as the client does when it connects it, writing its start tag and its declarative shadow root:
 * the component is constructed and bound, its injector starts, then `onInit` runs and the template is rendered into the
 * shadow root, the stylesheet first, and the attributes and the classes `@HostAttribute` declares are written once the template is
 * rendered, before the start tag is, with the trigger hydrating the element its `@WebComponent` declares, if other than
 * `load`, in `data-xd-hydrate`. `afterRender` does not run, since nothing is rendered into a document.
 *
 * A customized built-in element holds its selector in its `is` attribute, first. Without a template it has no shadow
 * root: `data-xd-client` tells the browser to wait for its hydration all the same, as it waits for the one of a component
 * rendering only in the browser, so that its inputs are set before its `onInit` runs.
 *
 * Constructed, the element gets the node it is written into as its `parentNode` (see `ServerRuntime.parent`), so that its
 * code finds its ancestors as in the browser, and starts its injector (see `startInjector`), calling the initializers its
 * class holds; its template is rendered with its shadow root as the parent. A component waiting for its injectors (see
 * `waitForInitializers` of `@xaendar/di`) runs `onInit` and is written once they are over, as a part of the output rendered
 * later, its light DOM written meanwhile after it; when they fail, the page fails, as a promise of an asynchronous
 * structural directive rejecting, which no `@try` catches.
 *
 * @param out - The output.
 * @param tagName - The tag name of the component, the one it extends for a customized built-in element.
 * @param is - The selector of a customized built-in element, `undefined` for an autonomous one.
 * @param Component - The class of the component.
 * @param definition - What the server renders the component with, `undefined` for a customized built-in element
 *   without a template.
 * @param bind - Binds the component before `onInit` runs. It returns the inputs no template sets in the browser,
 *   serialized, if any: the ones of the root of a page or of a component a static one renders, written into the
 *   `data-xd-inputs` attribute of its start tag, which the browser sets them from (see `CustomElement`). Set once the
 *   template is rendered, the attribute is never read by the code of the component.
 * @param scope - The scope the component is created in, `undefined` for the global registry: its element holds the
 *   name of the scope (see `_SCOPE_ATTRIBUTE`), and its shadow root no registry.
 * @param direct - Applies the custom directives the template gives the component, once it is rendered, as the client
 *   does; none for the root of a page.
 * @returns The element of the component.
 */
export function _renderComponent<Component extends CustomElement>(out: ServerOutput, tagName: string, is: string | undefined, Component: Constructor<Component>, definition: ServerRenderDefinition | undefined, bind: Function<[element: Component], string | undefined>, scope?: ElementScope, direct?: Function<[element: CustomElement], void>): Component {
  const submits = collectEvents(Component, definition);
  definition?.modules && collectModules(definition.modules);
  const element = scope ? constructInRegistry(Component, scope.registry) : new Component();
  placeInTree(element, (_getComponentRuntime() as Partial<ServerRuntime>).parent ?? null);

  if (is !== undefined) {
    element.setAttribute('is', is);
  }

  if (scope) {
    element.setAttribute(_SCOPE_ATTRIBUTE, scope.name);
  }

  if (submits) {
    element.setAttribute(_SUBMIT_ATTRIBUTE, '');
  }

  const serializedInputs = bind(element);
  /*
    Bound in its tree, its injector starts as a browser connecting it starts it, before its onInit, each initializer in
    the runtime of the page, also the ones after an asynchronous one
  */
  const runtime = _getComponentRuntime();
  const waiting = startInjector(element, fn => _runOnServer(runtime, fn));
  // Outside of a page, as by code calling the helpers by itself, nothing disposes of it
  (runtime as Partial<ServerRuntime>).started?.push(element);
  if (!waiting) {
    connectComponent(out, tagName, Component, definition, element, serializedInputs, scope !== undefined, direct);
    return element;
  }

  // Waiting for its injectors, it is rendered once they are over, out of the synchronous segment running with the runtime of the page
  const { styles, parent } = runtime as Partial<ServerRuntime>;
  // A page over (failed, aborted) writes nothing: the component is not connected after its providers were disposed of
  out.push(Promise.resolve(waiting).then(() => (runtime as Partial<ServerRuntime>).ended ? [] : renderLater([], output => _runOnServer(runtime, () => _renderInTree(styles, parent as ServerParentNode, () => connectComponent(output, tagName, Component, definition, element, serializedInputs, scope !== undefined, direct))))));
  return element;
}

/**
 * Collects the modules the browser needs to hydrate a component, for the head of the page, unless the component is in the
 * content of a `@hydrate` (see `ServerRuntime.modules`).
 *
 * @param modules - The URLs of the modules.
 */
function collectModules(modules: readonly string[]): void {
  const runtime = _getComponentRuntime() as Partial<ServerRuntime>;
  if (runtime.modules && !runtime.styles!.inert) {
    for (let i = 0; i < modules.length; i++) {
      runtime.modules.add(modules[i]);
    }
  }
}

/**
 * Gives a component constructed on the server its place in the tree (see `ServerRuntime.parent`), none outside of a
 * page. An element of a DOM a test emulates (happy-dom, rendering the page a spec then hydrates) keeps its own
 * `parentNode` and `isConnected`, read-only: own properties shadow them, `isConnected` read as the server DOM reads it,
 * so that its injector finds the providers of the page, never the root of the document of the test, nor refuses it as
 * not connected. The element is never inserted: nothing of the emulated DOM reads them.
 *
 * @param element - The element of the component.
 * @param parent - The node it is written into, `null` outside of a page.
 */
function placeInTree(element: CustomElement, parent: ServerParentNode | null): void {
  const constructed: unknown = element;
  if (constructed instanceof ServerElement) {
    constructed.parentNode = parent;
    return;
  }

  Object.defineProperty(element, 'parentNode', { value: parent, configurable: true });
  Object.defineProperty(element, 'isConnected', { get: Object.getOwnPropertyDescriptor(ServerElement.prototype, 'isConnected')!.get, configurable: true });
}

/**
 * Renders a component constructed and bound as a browser connecting it does (see {@link _renderComponent}): its
 * resources start, as a browser starts its effects, `onInit` of its host directives runs, then its own, then its start tag and its declarative shadow root are
 * written, once the runs of its resources settle (see {@link writeComponent}): the HTML is the one the browser renders
 * first, whatever reads them. Waiting, it is written later, out of the synchronous segment running with the runtime of
 * the page, as a component waiting for its injectors, its light DOM written meanwhile; what its template throws then is
 * caught by the `@try` whose content renders it, as in its first render in a browser (see `_renderInTry`); none when it
 * is reached in a part rendered later anyway, the `@try` written already.
 *
 * @param out - The output.
 * @param tagName - The tag name of the component, the one it extends for a customized built-in element.
 * @param Component - The class of the component.
 * @param definition - What the server renders the component with, `undefined` for a customized built-in element
 *   without a template.
 * @param element - The element of the component, bound.
 * @param serializedInputs - The inputs written into its `data-xd-inputs` attribute, if any.
 * @param inScope - Whether the component is created in a scope.
 * @param direct - Applies the custom directives the template gives the component, if any.
 */
function connectComponent(out: ServerOutput, tagName: string, Component: Constructor<CustomElement>, definition: ServerRenderDefinition | undefined, element: CustomElement, serializedInputs: string | undefined, inScope: boolean, direct: Function<[element: CustomElement], void> | undefined): void {
  _startResources(element);
  // Started before the component, so its onInit finds them ready
  element.hostDirectives.forEach(runOnInit);
  runOnInit(element);
  const waits = _endResourceWaits(element);
  if (!waits) {
    writeComponent(out, tagName, Component, definition, element, serializedInputs, inScope, direct);
    return;
  }

  const runtime = _getComponentRuntime();
  const { styles, parent, tryBlock } = runtime as Partial<ServerRuntime>;
  // A browser renders it in the @try around: the @try is written once it is
  if (tryBlock) {
    tryBlock.waits = true;
  }

  // The runs never reject: a resource failing ends in `error`, which the component renders. A page over writes nothing
  out.push(Promise.all(waits).then(() => (runtime as Partial<ServerRuntime>).ended ? [] : _renderInTry(runtime as Partial<ServerRuntime>, tryBlock, () => renderLater([], output => _runOnServer(runtime, () => _renderInTree(styles, parent as ServerParentNode, () => writeComponent(output, tagName, Component, definition, element, serializedInputs, inScope, direct)))))));
}

/**
 * Runs the `onInit` of a component or of a directive. The page does not wait for the promise an `async` one gives, which
 * nothing reads: its rejection is reported here, since Node ends the process of the server, and every page it renders,
 * for one nobody handles. Once the page is over it is not even an error: its requests are aborted.
 *
 * @param owner - The component or the directive.
 */
function runOnInit(owner: { onInit?(): unknown }): void {
  const result = owner.onInit?.();
  if (result instanceof Promise) {
    const runtime = _getComponentRuntime() as Partial<ServerRuntime>;
    result.catch(error => runtime.ended || console.error(error));
  }
}

/**
 * Writes a component connected (see {@link connectComponent}): its start tag, with the host attributes of the component
 * and of its host directives, read once the template is rendered, what the directives of the template write and the
 * trigger of its hydration, its declarative shadow root, then the content its code or a directive assigns to its
 * `innerHTML`.
 *
 * @param out - The output.
 * @param tagName - The tag name of the component, the one it extends for a customized built-in element.
 * @param Component - The class of the component.
 * @param definition - What the server renders the component with, `undefined` for a customized built-in element
 *   without a template.
 * @param element - The element of the component, bound.
 * @param serializedInputs - The inputs written into its `data-xd-inputs` attribute, if any.
 * @param inScope - Whether the component is created in a scope.
 * @param direct - Applies the custom directives the template gives the component, if any.
 */
function writeComponent(out: ServerOutput, tagName: string, Component: Constructor<CustomElement>, definition: ServerRenderDefinition | undefined, element: CustomElement, serializedInputs: string | undefined, inScope: boolean, direct: Function<[element: CustomElement], void> | undefined): void {
  // The start tag is written in its place once the template is rendered, with the attributes of the host
  const startTag = out.push('') - 1;
  definition ? renderShadowRoot(out, element, definition, inScope) : element.setAttribute(_CLIENT_ATTRIBUTE, '');
  _applyHostAttributes(element, element);
  element.hostDirectives.forEach(directive => _applyHostAttributes(directive, element));
  direct?.(element);
  const hydrate = getSsrMetadata(Component)?.hydrate;
  if (hydrate && hydrate !== 'load') {
    element.setAttribute(_HYDRATE_ATTRIBUTE, hydrate);
  }

  if (serializedInputs !== undefined) {
    element.setAttribute(_SERVER_INPUTS_ATTRIBUTE, serializedInputs);
  }

  out[startTag] = writeStartTag(tagName, element);
  // After its shadow root, the first of its light DOM
  if (element.innerHTML !== undefined) {
    out.push(element.innerHTML);
  }
}

/**
 * Writes the declarative shadow root of a component: its stylesheet, then the `<style>` holding the inline styles of the
 * elements of its template, which their `data-xd-style` attribute refers to (see `_SERVER_STYLE_ATTRIBUTE`), then its
 * template. The `<style>` elements hold the nonce of the `Content-Security-Policy` of the response, if any. Rendered
 * outside of a page, by code calling the helpers by itself, the elements keep their `style` attribute.
 *
 * A shadow root holding elements of a scope, the one of a component of a scope or of a template naming scopes (see
 * `ServerRenderFunction.scoped`), has no registry (`shadowrootcustomelementregistry`): the browser gives each element
 * its own before the hydration (see `claimShadowRoot` of core).
 *
 * @param out - The output.
 * @param element - The element of the component, bound.
 * @param definition - What the server renders the component with.
 * @param inScope - Whether the component is created in a scope.
 */
function renderShadowRoot(out: ServerOutput, element: CustomElement, definition: ServerRenderDefinition, inScope: boolean): void {
  const runtime = _getComponentRuntime() as Partial<ServerRuntime>;
  const { nonce } = runtime;
  out.push(writeShadowRootTemplate(element.shadowRoot, inScope || !!definition.render.scoped));
  if (definition.css) {
    out.push(`<style${writeNonceAttribute(nonce)}>${definition.css}</style>`);
  }

  if (!runtime.styles) {
    definition.render.call(element, out);
    out.push('</template>');
    return;
  }

  // Written in its place once the template is rendered, with the rules of its elements
  const styles: ServerStyles = { blocks: null, inert: runtime.styles.inert };
  const slot = out.push('') - 1;
  _renderInTree(styles, element.shadowRoot as unknown as ServerShadowRoot, () => definition.render.call(element, out));
  out[slot] = writeShadowStyles(out, slot + 1, styles, nonce);
  out.push('</template>');
}

/**
 * Writes the start tag of the declarative shadow root of a component, with the options its `@WebComponent` declares
 * (`shadowRoot`), which the parser of the browser gives the shadow root it attaches: the shadow root the component
 * adopts when it hydrates has them already. The server assigns no slot: with `slotAssignment: 'manual'`, the component
 * assigns them once it hydrates.
 *
 * @param root - The shadow root the element attached, `null` for an element attaching none.
 * @param scoped - Whether the shadow root holds elements of a scope, which leaves it without registry.
 * @returns The start tag.
 */
function writeShadowRootTemplate(root: Pick<ShadowRoot, 'delegatesFocus' | 'serializable' | 'slotAssignment'> | null, scoped: boolean): string {
  let tag = '<template shadowrootmode="open"';
  if (scoped) {
    tag += ' shadowrootcustomelementregistry';
  }

  if (root?.delegatesFocus) {
    tag += ' shadowrootdelegatesfocus';
  }

  if (root?.slotAssignment === 'manual') {
    tag += ' shadowrootslotassignment="manual"';
  }

  if (root?.serializable) {
    tag += ' shadowrootserializable';
  }

  return tag + '>';
}

/**
 * Adds the events a component listens to, in its template and with `@HostListener` on its element (its own and its
 * host directives'), to the ones the event contract of the page records. A `@HostListener` of the window or of the document is left out: it hears the
 * events from when it is added, and there is no element of the component to replay them to. Rendered outside of a page,
 * by code calling the helpers by itself, there is no contract to tell.
 *
 * @param Component - The class of the component.
 * @param definition - What the server renders the component with, `undefined` for a customized built-in element without
 *   a template.
 * @returns `true` when a `@HostListener` listens to `submit` on its element (see {@link collectHostListeners}).
 */
function collectEvents(Component: Constructor<CustomElement>, definition: ServerRenderDefinition | undefined): boolean {
  const pageEvents = (_getComponentRuntime() as Partial<ServerRuntime>).events;
  const events = definition?.render.events;
  if (pageEvents && events?.length) {
    for (let i = 0; i < events.length; i++) {
      pageEvents.add(events[i]);
    }
  }

  // Its host directives listen to its element too, once it hydrates
  let submits = collectHostListeners(Component, pageEvents);
  const { directives } = _resolveHostDirectives(Component);
  for (let i = 0; i < directives.length; i++) {
    submits = collectHostListeners(directives[i].directive, pageEvents) || submits;
  }

  return submits;
}

/**
 * Adds to the events of the page the ones a component or a directive listens to on its element with `@HostListener`
 * (not on `window:` or `document:`), so that the event contract records them before the hydration, as the ones of the
 * templates.
 *
 * @param klass - The class of the component or of the directive.
 * @param pageEvents - The events of the page, `undefined` outside of a page.
 * @returns `true` when it listens to `submit` on its element: the element is marked with `_SUBMIT_ATTRIBUTE`, as one a
 *   template listens to `submit` on, so that the contract stops a submission before the hydration, the listener calling
 *   `preventDefault()` only once it runs. A form submitting by itself would navigate, the fields in the address.
 */
function collectHostListeners(klass: object, pageEvents: Set<string> | undefined): boolean {
  const hostListeners = (klass as Record<symbol, { hostListeners?: Array<{ name: string, target?: string }> } | undefined>)[Symbol.for('Symbol.metadata')]?.hostListeners;
  let submits = false;
  if (hostListeners?.length) {
    for (let i = 0; i < hostListeners.length; i++) {
      const { name, target } = hostListeners[i];
      if (!target) {
        pageEvents?.add(name);
        submits ||= name === 'submit';
      }
    }
  }

  return submits;
}

/**
 * Creates the states merging the sources of the `class`, of the `style` and of the `part` of an element written through
 * the runtime, before its bindings are applied, and merges its other attributes, whose states are created when a source
 * first writes them (see `_mergeAttributes`): its template, its directives and the component it is all write them once,
 * merged with the precedence of the client, whatever the order they are applied in, so that the final value is written.
 *
 * @param element - The element.
 */
function prepareStyling(element: Element): void {
  _createStylingState(element, 'class');
  _createStylingState(element, 'style');
  _createStylingState(element, 'part');
  _mergeAttributes(element);
}

/**
 * Applies the bindings of an element: the attributes and the classes in order, through their setters, then the ones of
 * the branch each conditional binding selects, nested ones included.
 *
 * @param element - The element.
 * @param context - The runtime context of the element, which the expressions read.
 * @param bindings - The bindings of the element, or of a branch.
 * @param directives - Collects the custom directives of the selected branches.
 * @param inputs - Collects the values bound to the inputs of a component, by the name of their property, if they are
 *   needed.
 */
function applyBindings(element: Element, context: _Context, bindings: ServerBindings, directives: Array<readonly ServerDirective[]>, inputs?: Dictionary<string, unknown>): void {
  const { attributes, conditionalBindings } = bindings;
  if (attributes?.length) {
    for (let i = 0; i < attributes.length; i++) {
      const attribute = attributes[i];
      if (inputs && isInputSetter(attribute.setter)) {
        // Read once, set and written alike: an expression giving another value at each call (a counter, a date) gave the
        // HTML one value and `data-xd-inputs` another
        const value = valueOf(attribute, context);
        inputs[attribute.name] = value;
        const setter = attribute.setter === _setExposedInput || attribute.setter === _setExpressionExposedInput ? _setExposedInput : _setInput;
        setter(context, element, { ...attribute, value } as ServerAttribute & Parameters<typeof _setInput>[2]);
      } else {
        attribute.setter(context, element, attribute);
      }
    }
  }

  if (conditionalBindings?.length) {
    for (let i = 0; i < conditionalBindings.length; i++) {
      const branch = _selectBranch(conditionalBindings[i], context);
      if (branch) {
        applyBindings(element, context, branch, directives, inputs);
        if (branch.directives?.length) {
          directives.push(branch.directives);
        }
      }
    }
  }
}

/**
 * Computes the value of a binding: the literal, or the value of its expression, a function of the module of the
 * template called with the component and the context.
 *
 * @param attribute - The binding.
 * @param context - The runtime context of the element.
 * @returns The value.
 */
function valueOf({ value }: ServerAttribute, context: _Context): unknown {
  return typeof value === 'function' ? value.call(context[_COMPONENT], context) : value;
}

/**
 * Applies the custom directives a template gives an element, the ones of the element first, then the ones of the
 * selected branches (see {@link applyDirectives}). In development it warns when the element holds both the content a
 * directive assigned and the children of its template: the server writes the two, and the hydration, which renders the
 * second alone, removes the first.
 *
 * @param element - The element.
 * @param context - The runtime context of the element.
 * @param config - The element, with its directives, if any.
 * @param branches - The directives of the selected branches.
 * @param creation - What renders the components they create into the element, `undefined` to leave them to the browser.
 * @throws When no custom directive is registered for the selector of a directive.
 */
function applyTemplateDirectives(element: Element, context: _Context, { tagName, directives, children }: ServerElementConfig, branches: ReadonlyArray<readonly ServerDirective[]>, creation?: ServerCreation): void {
  // What the code of a component assigned to its own content is not of its directives
  const own = element.innerHTML;
  if (directives?.length) {
    applyDirectives(element, context, directives, creation);
  }

  for (let i = 0; i < branches.length; i++) {
    applyDirectives(element, context, branches[i], creation);
  }

  if (_DEV_MODE && children && element.innerHTML && element.innerHTML !== own) {
    console.warn(`Xaendar: a directive of <${tagName}> writes its content, and the template gives it children too: the page of the server holds both, and the hydration keeps the children alone. Leave the element empty in the template, or write the content in another one`);
  }
}

/**
 * Applies custom directives to an element, as the client does once its bindings are applied (see {@link _ssrStartTag}).
 *
 * @param element - The element.
 * @param context - The runtime context of the element.
 * @param directives - The directives.
 * @param creation - What renders the components they create into the element, `undefined` to leave them to the browser.
 * @throws When no custom directive is registered for the selector of a directive.
 */
function applyDirectives(element: Element, context: _Context, directives: readonly ServerDirective[], creation: ServerCreation | undefined): void {
  for (let i = 0; i < directives.length; i++) {
    const descriptor = directives[i];
    const { attributes, order } = descriptor;
    applyDirective(element, _resolveDirective(descriptor, CustomDirective, context), order ?? 0, directive => {
      if (attributes?.length) {
        for (let j = 0; j < attributes.length; j++) {
          const attribute = attributes[j];
          attribute.setter(context, directive, attribute);
        }
      }
    }, creation);
  }
}

/**
 * Applies the custom directives `createComponent` gives a component (see {@link renderCreated}), once it is rendered: the
 * ones without condition, then the ones whose condition holds, as the browser does.
 *
 * @param element - The element of the component.
 * @param entries - The directives, as `createComponent` takes them.
 * @throws When a directive is not a custom directive, and as `createComponent`, for the inputs.
 */
function applyCreatedDirectives(element: Element, entries: NonNullable<CreateComponentOptionsWithOptionalTarget<CustomElement>['directives']>): void {
  const directives = entries.map(entry => typeof entry === 'function' ? { directive: entry } : entry);
  const applied = [...directives.filter(({ condition }) => !condition), ...directives.filter(({ condition }) => condition?.())];
  for (const { directive: Directive, properties } of applied) {
    applyDirective(element, _resolveDirective({ selector: Directive }, CustomDirective, undefined), 0, directive => _setCreatedInputs(directive, Directive, properties), undefined);
  }
}

/**
 * Applies a custom directive to an element, after the host directives of a component: it is constructed and given the
 * element, its properties are set, then `onInit` runs and the attributes and the classes of its `@HostAttribute` are
 * written.
 *
 * @param element - The element.
 * @param Directive - The class of the directive.
 * @param order - The position of the directive among the ones the template gives the element.
 * @param bind - Sets the properties of the directive.
 * @param creation - What renders the components its `onInit` creates into the element, if any.
 */
function applyDirective(element: Element, Directive: Constructor<CustomDirective>, order: number, bind: Function<[directive: CustomDirective], void>, creation: ServerCreation | undefined): void {
  const runtime = _getComponentRuntime() as Partial<ServerRuntime>;
  const directive = new Directive();
  directive[_SET_DIRECTIVE_ELEMENT] = element;
  directive[_DIRECTIVE_ORDER] = (element instanceof CustomElement ? element.hostDirectives.size : 0) + order;
  bind(directive);
  const previous = runtime.creation;
  runtime.creation = creation;
  try {
    runOnInit(directive);
  } finally {
    runtime.creation = previous;
  }

  _applyHostAttributes(directive, element);
  // Its listeners are added once the element hydrates: the contract records their events meanwhile
  if (collectHostListeners(Directive, runtime.events)) {
    element.setAttribute(_SUBMIT_ATTRIBUTE, '');
  }
}

/**
 * Applies the bindings of the element of a component rendering only in the browser: the attributes and the classes as
 * {@link applyBindings} does, the inputs collected only when no template sets them in the browser.
 *
 * @param element - The element.
 * @param context - The runtime context of the element, which the expressions read.
 * @param bindings - The bindings of the element, or of a branch.
 * @param options - What the compiler knows of the component.
 * @param inputs - Collects the values bound to the inputs, by the name of their property.
 */
function applyClientBindings(element: Element, context: _Context, bindings: ServerBindings, options: ClientComponentOptions, inputs: Dictionary<string, unknown>): void {
  const { attributes, conditionalBindings } = bindings;
  if (attributes?.length) {
    for (let i = 0; i < attributes.length; i++) {
      const attribute = attributes[i];
      if (!isInputSetter(attribute.setter)) {
        attribute.setter(context, element, attribute);
      } else if (options.island) {
        inputs[attribute.name] = valueOf(attribute, context);
      }
    }
  }

  if (conditionalBindings?.length) {
    for (let i = 0; i < conditionalBindings.length; i++) {
      const branch = _selectBranch(conditionalBindings[i], context);
      if (branch) {
        applyClientBindings(element, context, branch, options, inputs);
      }
    }
  }
}

/**
 * Tells whether the setter of a binding sets an input: the compiler binds the inputs it knows through the setters of the
 * inputs, by the name of their property, and the inputs of host directives through the ones of the exposed inputs, by
 * the name they are exposed with, which the browser sets them with too.
 *
 * @param setter - The setter of the binding.
 * @returns `true` when it sets an input.
 */
function isInputSetter(setter: ServerAttribute['setter']): boolean {
  return setter === _setInput || setter === _setExpressionInput || setter === _setExposedInput || setter === _setExpressionExposedInput;
}

/**
 * Writes the start tag of an element, with its attributes in the order they are written. Its `style` attribute, which a
 * `Content-Security-Policy` blocks without `'unsafe-inline'`, is moved into a rule of the `<style>` of its tree, the
 * element holding the index of the rule in its `data-xd-style` attribute (see `addStyleRule`). Rendered outside of a
 * page, by code calling the helpers by itself, the element keeps its `style` attribute.
 *
 * @param tagName - The tag name of the element.
 * @param element - The element.
 * @returns The start tag.
 */
function writeStartTag(tagName: string, element: Element): string {
  const { styles } = _getComponentRuntime() as Partial<ServerRuntime>;
  let tag = `<${tagName}`;
  const names = element.getAttributeNames();
  for (let i = 0; i < names.length; i++) {
    const name = names[i];
    const value = element.getAttribute(name)!;
    if (name !== 'style' || !styles) {
      tag = `${tag} ${name}="${escapeAttribute(value)}"`;
      continue;
    }

    const index = addStyleRule(styles, value);
    if (index !== undefined) {
      tag = `${tag} ${_SERVER_STYLE_ATTRIBUTE}="${toStyleAttribute(styles, index)}"`;
    }
  }

  return `${tag}>`;
}
