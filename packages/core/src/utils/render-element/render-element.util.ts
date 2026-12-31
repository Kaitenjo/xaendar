import { membersOf } from '@xaendar/internals/dom';
import type { _Effect as Effect } from '@xaendar/reactivity';
import { _createEffect as createEffect, _queueUpdate as queueUpdate, untracked } from '@xaendar/reactivity';
import { _SSR_MARKERS, COMPONENT, CONTENT, DIRECTIVE_AFTER_RENDER, DIRECTIVE_CONNECT, DIRECTIVE_ORDER, HEADER, LAYOUT, MAX_BLOCK_RENDERS, POSITION, SET_DIRECTIVE_ELEMENT } from '../../costants';
import { AppliedDirective } from '../../models/applied-directive/applied-directive';
import { AttributeUnbinding } from '../../models/attribute-unbinding/attribute-unbinding';
import type { CustomDirective } from '../../models/custom-directive/custom-directive';
import { CustomElement } from '../../models/custom-element/custom-element';
import { StructuralDirective } from '../../models/structural-directive/structural-directive';
import { TemplateListener } from '../../models/template-listener/template-listener';
import { _bindSite } from '../../signals/binding/binding';
import { isInputSignal } from '../../signals/input/input-instance.symbol';
import { INPUT_SIGNAL_SET_SYMBOL } from '../../signals/input/input-set.symbol';
import type { SettableInputSignal } from '../../signals/types/settable-input-signal.type';
import type { BindingHost } from '../../types/binding-host.type';
import type { ConditionalBindingRun } from '../../types/conditional-binding-run.type';
import type { _Context } from '../../types/context.type';
import type { ElementBinding } from '../../types/element-binding.type';
import type { ElementDirectives } from '../../types/element-directives.type';
import type { NodeBlock } from '../../types/node-block.type';
import type { NodeStrategy } from '../../types/node-strategy.type';
import type { RenderChildren } from '../../types/render-children.type';
import type { RenderConditionalBinding } from '../../types/render-conditional-binding.type';
import type { RenderElementAttributeTemplateValue } from '../../types/render-element-attribute-template-value.type';
import type { RenderElementAttribute } from '../../types/render-element-attribute.type';
import type { _RenderElementBinding } from '../../types/render-element-binding.type';
import type { RenderElementChild } from '../../types/render-element-child.type';
import type { RenderElementConditionalBinding } from '../../types/render-element-conditional-binding.type';
import type { RenderElementDirective } from '../../types/render-element-directive.type';
import type { RenderElementEvent } from '../../types/render-element-event.type';
import type { RenderElementStructuralDirectiveConditionalBinding } from '../../types/render-element-structural-directive-conditional-binding.type';
import type { RenderElementStructuralDirective } from '../../types/render-element-structural-directive.type';
import type { RenderElement } from '../../types/render-element.type';
import type { StructuralDirectiveRun } from '../../types/structural-directive-run.type';
import type { StructuralElement } from '../../types/structural-element.type';
import type { StructuralEvaluation } from '../../types/structural-evaluation.type';
import type { _RenderStyling } from '../../types/styling/render-styling.type';
import type { TextBinding } from '../../types/text-binding.type';
import { _addAppliedDirective } from '../applied-directives/applied-directives.util';
import { _prepareAttributes, removeTemplateAttribute, writeTemplateAttribute } from '../attribute-binding/attribute-binding.util';
import { _setContentTemplates } from '../content-templates/content-templates.util';
import { _scope, addCleanup, blockAnchor, blockParent, clear, containerSlot, disposeReporting, EMPTY_LAYOUT, getNodeStrategy, renderBlock, setNodeStrategy, STRUCTURAL_LAYOUT, suspendScope, swapNodeStrategy, trackNode } from '../context/context.util';
import { CREATE_NODES } from '../create-nodes/create-nodes.util';
import { DEV_MODE } from '../dev-mode/dev-mode.util';
import { copyElement, writeStatics } from '../element-copy/element-copy.util';
import { _setElementRef } from '../element-refs/element-refs.util';
import { _dropPendingInput, _exposedInputOf, _keepPendingInput } from '../host-directives/host-directives.util';
import { prepareHostMerge } from '../host-merge/host-merge.util';
import { HYDRATION } from '../hydration-flag/hydration-flag.util';
import { _renderLiteralText, _renderText, _updateText } from '../render-text/render-text.util';
import { reportError } from '../report-error/report-error.util';
import { _resolveDirective, CUSTOM_DIRECTIVE_KIND } from '../resolve-directive/resolve-directive.util';
import { _selectBranch } from '../select-branch/select-branch.util';
import { STALE_REMOVAL } from '../stale-keys/stale-keys.util';
import { _prepareBranchStyling, _prepareStyling, enableStylingMerge, removeServerStyling } from '../styling-binding/styling-binding.util';
import { TEMPLATE_CONTENT_POLICY, toTrustedAttribute, toTrustedHtml } from '../trusted-html/trusted-html.util';
import { connectChild } from '../try-scope/try-scope.util';

/**
 * Whether a conditional binding is clearing the branch it no longer applies, its element staying (see
 * {@link _leavingBranch}).
 */
let leavingBranch = false;

/**
 * Creates a DOM element, applies attributes and event listeners, appends it
 * to the parent, renders its children and registers cleanup functions in the current context.
 *
 * The element is described by a constant of the module of the template (see `RenderElement`), shared by every element
 * it describes: static (literal) attribute values are set once via `setAttribute`, dynamic ones are bindings, functions
 * of the module the runtime calls with the component and the context (see `_bindSite`), which update the attribute
 * whenever a signal or a variable of the template they read changes. Event listeners are attached as objects calling
 * the handler of the template (see `TemplateListener`), removed when the context is cleared. The children are rendered
 * in the context the element is rendered in, or in a child of it when they need one (see `renderElementChildren`), so
 * they are destroyed along with it.
 *
 * When structural directives are applied, the element, along with its children, is rendered only while every one of them
 * allows it: the condition of the rendering is the AND of the outcomes of the structural directives currently applied, either
 * directly or through the selected branch of a conditional binding. While none is applied the element is rendered.
 *
 * Each structural directive evaluates {@link StructuralDirective.shouldRender} inside its own effect, which keeps its
 * outcome; when one changes, the element is updated once the effects that ran before are over: when the AND changed, it
 * is rendered in a child context, or destroyed by clearing that context. The structural directives, and the conditional
 * bindings applying them, live in the current context, so they outlive the element they create and destroy.
 *
 * An asynchronous outcome is kept once it settles: until then, the directive keeps its previous outcome, and one still
 * without any outcome neither renders nor destroys the element. The element is inserted before an anchor placed where
 * it belongs, so it keeps its position among its siblings however many times it is created again.
 *
 * @param parentNode - The parent HTML element to append the new element to.
 * @param context - The current template execution scope.
 * @param anchor - The node to insert the element before, or `null` to append it.
 * @param element - The element to render, a constant of the module of the template.
 * @throws When no directive of the expected kind is registered for the selector of a directive, and, in the content of a
 *   `@try`, the error of the component the element is.
 */
export function _renderElement(parentNode: Element, context: _Context, anchor: Comment | null, element: RenderElement): void {
  element.structuralDirectives?.length || element.structuralConditionalBindings?.length
    ? _renderStructuralElement(parentNode, context, anchor, element)
    : renderElement(parentNode, context, anchor, element, element.slot, prepareElement, ELEMENT_DIRECTIVES);
}

/**
 * Renders an element holding only attributes, listeners, styling and children, see {@link _renderElement}: the compiler
 * calls it for an element applying no directive, conditional binding, ref, content template, shared attribute or static
 * content, whose `class`, `style` and `part` no other source may write (see `RenderElement.styling`).
 *
 * N.B. Deliberate, to keep the bundle small: the compiler calls the function rendering what the element holds
 * ({@link _renderPlainElement}, {@link _renderRefElement}, {@link _renderComponentElement},
 * {@link _renderDirectiveElement}, {@link _renderBoundElement}, {@link _renderStructuralElement}), so that the code of
 * the directives, the conditional bindings, the refs, the content templates, the shared attributes, the styling merged
 * with other sources and the structural directives reaches only the bundle of an application whose templates use them,
 * which one function reading the constant would always keep. {@link _renderElement} stays for the templates compiled
 * before. Do not call {@link _renderElement} from generated code.
 *
 * @param parentNode - The parent HTML element to append the new element to.
 * @param context - The current template execution scope.
 * @param anchor - The node to insert the element before, or `null` to append it.
 * @param element - The element to render, a constant of the module of the template.
 * @throws In the content of a `@try`, the error of the component the element is.
 */
export function _renderPlainElement(parentNode: Element, context: _Context, anchor: Comment | null, element: RenderElement): void {
  renderElement(parentNode, context, anchor, element, element.slot, null, null);
}

/**
 * Renders an element holding a ref in addition to what {@link _renderPlainElement} renders.
 *
 * @param parentNode - The parent HTML element to append the new element to.
 * @param context - The current template execution scope.
 * @param anchor - The node to insert the element before, or `null` to append it.
 * @param element - The element to render, a constant of the module of the template.
 * @throws In the content of a `@try`, the error of the component the element is.
 */
export function _renderRefElement(parentNode: Element, context: _Context, anchor: Comment | null, element: RenderElement): void {
  renderElement(parentNode, context, anchor, element, element.slot, prepareRef, null);
}

/**
 * Renders a component, or a custom element of another library, whose attributes or styling only its class may write
 * beside the template, applying no directive, conditional binding nor content template, see {@link _renderPlainElement}.
 * What merges the two comes with the host attributes of the classes (see `prepareHostMerge`), so an application
 * declaring none leaves it out of its bundle.
 *
 * @param parentNode - The parent HTML element to append the new element to.
 * @param context - The current template execution scope.
 * @param anchor - The node to insert the element before, or `null` to append it.
 * @param element - The element to render, a constant of the module of the template.
 * @throws In the content of a `@try`, the error of the component the element is.
 */
export function _renderComponentElement(parentNode: Element, context: _Context, anchor: Comment | null, element: RenderElement): void {
  renderElement(parentNode, context, anchor, element, element.slot, prepareShared, null);
}

/**
 * Renders an element applying directives, whose attributes and styling only they, and the component it is, may write
 * beside the template, or conditional bindings, whose attributes and styling no other source writes, but no content
 * template or static content, see {@link _renderPlainElement}: the elements `createComponent` creates too. What merges the
 * sources comes with the host attributes, as in {@link _renderComponentElement}.
 *
 * @param parentNode - The parent HTML element to append the new element to.
 * @param context - The current template execution scope.
 * @param anchor - The node to insert the element before, or `null` to append it.
 * @param element - The element to render, a constant of the module of the template.
 * @param prepare - Receives the element before it is bound and mounted, for `createComponent`. Defaults to what prepares
 *   the element of a template (see {@link prepareShared}).
 * @throws When no custom directive is registered for the selector of a directive, and, in the content of a `@try`, the
 *   error of the component the element is.
 */
export function _renderDirectiveElement(parentNode: Element, context: _Context, anchor: Comment | null, element: RenderElement, prepare: typeof prepareElement = prepareShared): void {
  renderElement(parentNode, context, anchor, element, element.slot, prepare, ELEMENT_DIRECTIVES);
}

/**
 * Renders an element applying no structural directive, holding content templates or static content, or conditional
 * bindings beside attributes or styling another source may write (see `RenderElement.shared` and
 * `RenderElement.styling`), see {@link _renderPlainElement}.
 *
 * @param parentNode - The parent HTML element to append the new element to.
 * @param context - The current template execution scope.
 * @param anchor - The node to insert the element before, or `null` to append it.
 * @param element - The element to render, a constant of the module of the template.
 * @throws When no custom directive is registered for the selector of a directive, and, in the content of a `@try`, the
 *   error of the component the element is.
 */
export function _renderBoundElement(parentNode: Element, context: _Context, anchor: Comment | null, element: RenderElement): void {
  renderElement(parentNode, context, anchor, element, element.slot, prepareElement, ELEMENT_DIRECTIVES);
}

/**
 * Creates a DOM element, applies its bindings and its directives, mounts it and renders its children, see {@link _renderElement}.
 *
 * @param parentNode - The parent HTML element to append the new element to.
 * @param context - The current template execution scope.
 * @param anchor - The node to insert the element before, or `null` to append it.
 * @param config - The element to render.
 * @param slot - The slot of the element in the context, if it is a top node of it.
 * @param prepare - Applies the ref, the static content, the shared attributes and the content templates, when the element
 *   may hold them.
 * @param directives - Applies the conditional bindings and the directives, when the element may apply them.
 * @throws When no custom directive is registered for the selector of a directive, and, in the content of a `@try`, the
 *   error of the component the element is.
 */
function renderElement(parentNode: Element, context: _Context, anchor: Comment | null, config: RenderElement, slot: number | undefined, prepare: typeof prepareElement | null, directives: ElementDirectives | null): void {
  const { statics, attributes, events, children } = config;
  const nodeStrategy = getNodeStrategy(context);
  // Not when `prepare` runs: it keeps the state of what several sources write before any attribute is there
  const copy = statics && !prepare && nodeStrategy === CREATE_NODES ? copyElement(config, statics) : undefined;
  const element = copy ?? nodeStrategy.element(context, parentNode, config.tagName, config.namespace, config.is, config.scope);
  trackNode(element, parentNode, context, slot);
  if (HYDRATION && STALE_REMOVAL.track && nodeStrategy.isLate?.(element)) {
    STALE_REMOVAL.track(element, config, context);
  }

  if (prepare) {
    prepare(element, context, config);
  }

  if (HYDRATION && directives && nodeStrategy !== CREATE_NODES) {
    directives.adopt(element, context, config);
  }

  if (statics && !copy) {
    writeStatics(element, statics);
  }

  if (attributes?.length) {
    bindProperties(element, context, attributes);
  }

  if (events?.length) {
    bindEvents(element, context, events);
  }

  // The directives of the branches selected before the element is mounted are applied once it is
  const binding = directives ? directives.bind(element, context, config) : undefined;
  /*
    Element is inserted in the DOM after the bindings because it triggers:
    connected callback -> onInit -> registered effects that could read
    inputs values. Adding the element before the binding would throw exception
    in some cases because inputs have their default value
    Ex: reading .field when an input is still undefined
    An element adopted from the HTML of the server is already in the DOM: mounting it starts the hydration of the
    component it is, at the same point. Inside a @try, the error of the component is thrown here
  */
  connectChild(nodeStrategy, element, parentNode, anchor);
  if (directives) {
    directives.apply(element, context, config, binding);
  }

  if (children) {
    renderElementChildren(element, context, nodeStrategy, children);
  } else if (config.text !== undefined) {
    renderElementText(element, context, nodeStrategy, config.text);
  }
}

/**
 * Keeps an element in the slot of the ref naming it, if any, and registers it for the queries looking for the ref.
 *
 * @param element - The element created.
 * @param context - The context the element is rendered in.
 * @param config - The element.
 */
function prepareRef(element: Element, context: _Context, config: RenderElement): void {
  const { ref } = config;
  if (ref) {
    context[config.refSlot!] = element;
    _setElementRef(element, ref);
  }
}

/**
 * Applies what an element whose template shares its attributes and its styling with the component it is, and with the
 * directives it applies, holds before its bindings (see {@link _renderComponentElement} and
 * {@link _renderDirectiveElement}): its ref, then what merges them with the host attributes of these.
 *
 * @param element - The element created.
 * @param context - The context the element is rendered in.
 * @param config - The element.
 */
function prepareShared(element: Element, context: _Context, config: RenderElement): void {
  prepareRef(element, context, config);
  prepareHostMerge(element, config, context);
}

/**
 * Applies what only some elements hold, before their bindings: the ref naming the element, the static content of a
 * standard `<template>`, the states of the attributes the component or the directives write too, the content
 * templates, passed like the inputs, before the component is connected, since its first render reads them, and the
 * marks of the `class`, `style` and `part` other sources may write (see `_prepareStyling`).
 *
 * @param element - The element created.
 * @param context - The context the element is rendered in.
 * @param config - The element.
 */
function prepareElement(element: Element, context: _Context, config: RenderElement): void {
  prepareRef(element, context, config);

  // A standard <template> the server wrote already holds its content: the parser of the browser put it there
  if (config.content && !(element as HTMLTemplateElement).content.firstChild) {
    element.innerHTML = toTrustedHtml(config.content, TEMPLATE_CONTENT_POLICY);
  }

  // The states of the other attributes the component or the directives write exist before the template writes them
  if (config.shared) {
    _prepareAttributes(element, config, context);
  }

  if (config.templates) {
    _setContentTemplates(element, context, config.templates);
  }

  // The bindings of `class`, `style` and `part` another source may write keep themselves in the sources of the element
  if (config.styling) {
    _prepareStyling(element, config, context);
  }
}

/**
 * Removes from an element adopted from the server what its conditional bindings no longer give it (see
 * {@link removeServerBranches}).
 *
 * @param element - The element adopted.
 * @param context - The context the element is rendered in.
 * @param config - The element.
 * @throws The error of a condition.
 */
function adoptElementBranches(element: Element, context: _Context, config: RenderElement): void {
  if (HYDRATION && config.conditionalBindings) {
    removeServerBranches(element, context, config.conditionalBindings);
  }
}

/**
 * Binds the conditional bindings of an element before it is mounted.
 *
 * @param element - The element created.
 * @param context - The context the element is rendered in.
 * @param config - The element.
 * @returns What applies the directives of the branches selected meanwhile once the element is mounted, if it has
 *   conditional bindings.
 * @throws When no custom directive is registered for the selector of a directive.
 */
function bindElementBranches(element: Element, context: _Context, config: RenderElement): ElementBinding | undefined {
  const { conditionalBindings } = config;
  if (!conditionalBindings?.length) {
    return undefined;
  }

  const binding: ElementBinding = { element, mounted: false, pending: null };
  bindConditionalBindings(context, conditionalBindings, binding, bindElementBranch);
  return binding;
}

/**
 * Applies the directives of an element once it is mounted: the ones of the branches of its conditional bindings selected
 * meanwhile, then its own.
 *
 * @param element - The element mounted.
 * @param context - The context the element is rendered in.
 * @param config - The element.
 * @param binding - What {@link bindElementBranches} returned.
 * @throws When no custom directive is registered for the selector of a directive.
 */
function applyElementDirectives(element: Element, context: _Context, config: RenderElement, binding: ElementBinding | undefined): void {
  if (binding) {
    applyPendingDirectives(binding);
  }

  const { directives } = config;
  if (directives?.length) {
    bindDirectives(element, context, directives);
  }
}

/**
 * The steps applying the conditional bindings and the directives of an element, given to {@link renderElement} by the
 * functions rendering elements that may apply them.
 *
 * N.B. Deliberate, to keep the bundle small: {@link renderElement}, which every element goes through, reaches the code of
 * the conditional bindings and of the directives only through these steps, the one of the hydration included. Do not
 * call it from there.
 */
const ELEMENT_DIRECTIVES: ElementDirectives = { adopt: adoptElementBranches, bind: bindElementBranches, apply: applyElementDirectives };

/**
 * Marks an element as mounted, then applies the directives of the branches of its conditional bindings selected before:
 * a branch selected from then on applies its directives at once.
 *
 * @param binding - The element.
 * @throws When no custom directive is registered for the selector of a directive.
 */
function applyPendingDirectives(binding: ElementBinding): void {
  binding.mounted = true;
  const { pending } = binding;
  if (pending?.length) {
    binding.pending = null;
    for (let i = 0; i < pending.length; i++) {
      const [context, directives] = pending[i];
      bindDirectives(binding.element, context, directives);
    }
  }
}

/**
 * Renders the children of an element in the context the element is rendered in: in a hydration, the children of an
 * element created in place of a node of the server not matching it are created too, the context getting their strategy
 * while they render. The context the children create for themselves, if any, the content of an element structural
 * directives are applied to, is held by the container of the scope of that element (see `STRUCTURAL_LAYOUT`).
 *
 * N.B. Deliberate, to save memory: the children are rendered in the context of the element, instead of one per element,
 * which a large table pays per cell, its strategy swapped while they render when theirs differs, instead of a context
 * of their own, which the compiler would have to count as a scope of the chain the children read their variables
 * through. Their effects and listeners are cleared with the context of the element, which removes the element and so
 * its children too. Do not create a context for them.
 *
 * @param element - The element.
 * @param context - The context the element is rendered in.
 * @param nodeStrategy - The strategy the element was got with.
 * @param children - Renders the children, or lists them.
 * @throws The error of the render of the children.
 */
function renderElementChildren(element: Element, context: _Context, nodeStrategy: NodeStrategy, children: RenderChildren | readonly RenderElementChild[]): void {
  const childrenStrategy = nodeStrategy.children(element);
  let ownContext: _Context | undefined;
  if (childrenStrategy === nodeStrategy) {
    ownContext = renderChildren(element, context, children);
  } else {
    swapNodeStrategy(context, childrenStrategy);
    try {
      ownContext = renderChildren(element, context, children);
    } finally {
      swapNodeStrategy(context, nodeStrategy);
    }
  }

  // What the server rendered in an element adopted and the browser did not adopt is removed
  childrenStrategy.finish(element);
  // Only the content of an element structural directives are applied to creates one, held by the scope of the element
  if (ownContext) {
    context[containerSlot(context)] = ownContext;
  }
}

/**
 * Renders the children of an element with the function its description names, or from the list it holds (see
 * `RenderElement.children`), as that function would: the server writes `<!---->` before an interpolation, and before a
 * text following one (see `getTextSeparators` of the compiler).
 *
 * @param element - The element.
 * @param context - The context its children are rendered in.
 * @param children - The function rendering them, or their list.
 * @returns The context the function creates for them, if any.
 */
function renderChildren(element: Element, context: _Context, children: RenderChildren | readonly RenderElementChild[]): _Context | undefined {
  if (typeof children === 'function') {
    // Only the content of an element structural directives are applied to may create a scope, held once it is rendered
    return context[LAYOUT] === STRUCTURAL_LAYOUT ? renderBlock(renderHeldChildren, element, context, undefined, undefined, children) : children(element, context);
  }

  let followsText = false;
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (typeof child === 'string') {
      _renderLiteralText(element as HTMLElement, context, child, null, followsText);
    } else if ('value' in child) {
      _renderText(element as HTMLElement, context, child, null, true);
    } else {
      renderElement(element, context, null, child, undefined, null, null);
    }

    followsText = typeof child === 'string' || 'value' in child;
  }

  return undefined;
}

/**
 * Renders the children of an element structural directives are applied to with the function its description names: the
 * block given to `renderBlock`, which holds the context the function creates for them, if any.
 *
 * @param element - The element.
 * @param context - The context the element is rendered in.
 * @param _anchor - Unused: the children are appended.
 * @param _nodeStrategy - Unused: the context has its own.
 * @param children - The function.
 * @returns The context the function creates for the children, if any.
 */
function renderHeldChildren(element: Element, context: _Context, _anchor: undefined, _nodeStrategy: undefined, children: RenderChildren): _Context | undefined {
  return children(element, context);
}

/**
 * Renders the text an element holds alone (see `RenderElement.text`), as `_renderLiteralText` or `_renderText` would in
 * a function rendering its children: adopted from the HTML of the server, a static value written only when it differs,
 * an interpolation bound to its node.
 *
 * @param element - The element.
 * @param context - The context the element is rendered in.
 * @param nodeStrategy - The strategy the element was got with.
 * @param text - The static text, or the binding of the interpolation.
 */
function renderElementText(element: Element, context: _Context, nodeStrategy: NodeStrategy, text: string | TextBinding): void {
  const childrenStrategy = nodeStrategy.children(element);
  if (typeof text === 'string') {
    const node = childrenStrategy.text(context, element, null, text, false);
    if (node.data !== text) {
      node.data = text;
    }
  } else {
    // The server writes `<!---->` before an interpolation
    _bindSite(context, text, childrenStrategy.text(context, element, null, '', true), _updateText);
  }

  childrenStrategy.finish(element);
}

/**
 * Binds a list of attributes to an HTML element, or a list of properties to a directive, each one through its setter.
 * When some of them declare an `unbind`, as the ones of a branch of a conditional binding, a single cleanup unbinds them
 * once the context is cleared (see `AttributeUnbinding`): when a setter throws, the ones bound before it.
 *
 * @param target - The element, or the directive, to bind the attributes to.
 * @param context - The current template execution scope.
 * @param attributes - The list of attributes to bind, constants of the module of the template.
 */
function bindProperties(target: Element | BindingHost, context: _Context, attributes: readonly _RenderElementBinding[]): void {
  let unbinds = false;
  let bound = 0;
  try {
    for (; bound < attributes.length; bound++) {
      const attribute = attributes[bound];
      (attribute.setter as RenderElementAttribute['setter'])(context, target, attribute as RenderElementAttribute);
      unbinds ||= !!attribute.unbind;
    }
  } finally {
    if (unbinds) {
      addCleanup(context, new AttributeUnbinding(context, target, bound === attributes.length ? attributes : attributes.slice(0, bound)));
    }
  }
}

/**
 * Gives an element without children some of its attributes once it is inserted, as the function rendering its children
 * (see `RenderElement.children`): the `src` and the `srcset` of the `<img>` of a `<picture>`, which WebKit asks for as
 * soon as they are written, before the image is in the `<picture>` whose `<source>` it shows instead.
 *
 * N.B. Deliberate, for the size of the bundles: only the templates holding such an image import it, and
 * {@link renderElement} knows nothing of it.
 *
 * @param attributes - The attributes, constants of the module of the template.
 * @returns The function writing them, or binding them.
 */
export function _bindOnceInserted(attributes: readonly _RenderElementBinding[]): RenderChildren {
  return (element, context) => {
    bindProperties(element, context, attributes);
    return undefined;
  };
}

/**
 * Binds a list of event listeners to an HTML element: each one is an object calling the handler of the template (see
 * `TemplateListener`), removed from the element when the context is cleared.
 *
 * @param element - The element to bind the events to.
 * @param context - The current template execution scope.
 * @param events - The list of events to bind to the element, constants of the module of the template.
 */
function bindEvents(element: Element, context: _Context, events: readonly RenderElementEvent[]): void {
  for (let i = 0; i < events.length; i++) {
    const event = events[i];
    const listener = new TemplateListener(element, event, context);
    membersOf(element).addEventListener(event.name, listener);
    addCleanup(context, listener);
  }
}

/**
 * Binds a list of conditional bindings, creating a child context for each of them: `bind` applies
 * the bindings of the selected branch of a conditional binding to the target in its child context, which is destroyed,
 * unbinding them, as soon as another branch, or none, is selected. The conditional bindings nested in a
 * branch are bound the same way while the branch is selected.
 *
 * The selection is a binding (see `_bindSite`): it is selected again whenever a signal or a variable of the template
 * its conditions read changes. Only the selection is tracked: a selection evaluated again without changing its outcome,
 * or a signal read while binding, never binds twice.
 *
 * @template Target - What the branches bind.
 * @template Bindings - The bindings held by each branch.
 * @param context - The current template execution scope.
 * @param conditionalBindings - The list of conditional bindings to bind, constants of the module of the template.
 * @param target - What the branches bind.
 * @param bind - Applies the bindings of a branch to the target, registering their cleanup in the given context: a
 *   function of this module.
 */
function bindConditionalBindings<Target, Bindings extends { readonly conditionalBindings?: ReadonlyArray<RenderConditionalBinding<Bindings>> }>(context: _Context, conditionalBindings: ReadonlyArray<RenderConditionalBinding<Bindings>>, target: Target, bind: ConditionalBindingRun<Target, Bindings>['bind']): void {
  for (let i = 0; i < conditionalBindings.length; i++) {
    const conditionalBinding = conditionalBindings[i];
    const run: ConditionalBindingRun<Target, Bindings> = { conditionalBinding, scope: _scope(context, EMPTY_LAYOUT), target, bind, current: undefined };
    _bindSite(context, conditionalBinding, run, _runConditionalBinding);
    // Held after the binding selecting its branch, so that a refresh selects the branch before refreshing it
    addCleanup(context, run);
  }
}

/**
 * Selects the branch of a conditional binding and applies it: the callback of the binding of
 * {@link bindConditionalBindings}, shared by every conditional binding, which the compiler names in the binding. Only
 * the selection is tracked. The conditions read the variables through the context of the branch, which declares none,
 * so they read the ones of the scope.
 *
 * The branch applied may write what the conditions read (the `onInit` of one of its directives): the effect running is
 * not notified of a write made during its own run, so they are read again, tracked, after each branch applied, and
 * another branch applied while they select it, as an `@if` renders again, at most `MAX_BLOCK_RENDERS` times: only after
 * a branch applied, so that a run keeping its branch evaluates them once. A branch throwing in a later run is reported
 * and another one applied when the conditions select it now, as an `@if` does (see `_runIf`).
 *
 * @template Target - What the branches bind.
 * @template Bindings - The bindings held by each branch.
 * @param _context - The context holding the conditional binding.
 * @param run - The conditional binding.
 * @throws When the branches applied keep changing the conditions selecting another one.
 */
export function _runConditionalBinding<Target, Bindings extends { readonly conditionalBindings?: ReadonlyArray<RenderConditionalBinding<Bindings>> }>(_context: _Context, run: ConditionalBindingRun<Target, Bindings>): void {
  const first = run.current === undefined;
  let selected = _selectBranch(run.conditionalBinding, run.scope);
  for (let applied = 1; ; applied++) {
    try {
      if (!untracked(() => applyBranch(run, selected))) {
        return;
      }
    } catch (error) {
      // Of a later run, not cleared meanwhile, whose conditions select another branch now: it is applied all the same
      if (first || run.current === undefined || _selectBranch(run.conditionalBinding, run.scope) === selected) {
        throw error;
      }

      reportError(error);
    }

    const again = _selectBranch(run.conditionalBinding, run.scope);
    if (again === selected) {
      return;
    }

    if (applied === MAX_BLOCK_RENDERS) {
      throw new Error(`A conditional binding applied ${MAX_BLOCK_RENDERS} branches in a row: each branch changes the conditions selecting another one`);
    }

    selected = again;
  }
}

/**
 * Applies the branch selected of a conditional binding, unbinding the one applied before, unless it is the same branch.
 * A branch throwing halfway is unbound, so that the element does not keep half of it: the conditional binding then
 * applies none, and its next run applies the branch selected again, as an `@if` renders again a branch that threw.
 *
 * @template Target - What the branches bind.
 * @template Bindings - The bindings held by each branch.
 * @param run - The conditional binding.
 * @param selected - The branch selected, `undefined` when no condition holds.
 * @returns `true` when a branch was applied or unbound, `false` also when what it bound cleared the scope holding it.
 * @throws The error of the branch, once unbound.
 */
function applyBranch<Target, Bindings extends { readonly conditionalBindings?: ReadonlyArray<RenderConditionalBinding<Bindings>> }>(run: ConditionalBindingRun<Target, Bindings>, selected: Bindings | undefined): boolean {
  /*
    In rare cases when the signals registered in the expression changes but the final value
    of the expression is equal to the previous one we do not perform anything
  */
  if (selected ? selected === run.current : !run.current) {
    // None applied, instead of not selected yet
    run.current ??= null;
    return false;
  }

  const { scope, target, bind, current } = run;
  run.current = selected ?? null;
  if (current) {
    unbindBranch(scope);
  }

  /*
    Selected branch could be null if
    - No switch cases match the current value and it lacks a default value
    - No If/ElseIf match the condition and it lacks an else value
  */
  if (selected) {
    try {
      bind(target, scope, selected);
      if (selected.conditionalBindings?.length) {
        bindConditionalBindings(scope, selected.conditionalBindings, target, bind);
      }
    } catch (error) {
      // Cleared meanwhile, it stays unbound
      if (run.current) {
        run.current = null;
      }

      // Adopting the element of the server, its hydration is over: the element stays as the server wrote it
      getNodeStrategy(scope) === CREATE_NODES ? unbindBranch(scope) : clear(scope);
      throw error;
    }

    // The scope holding the conditional binding was cleared by what the branch bound: what it bound since is unbound too
    if (run.current !== selected) {
      clear(scope);
      return false;
    }
  }

  return true;
}

/**
 * Removes from an element adopted from the server what it holds of the branches of its conditional bindings the browser
 * does not select, since the conditions may have changed after the server rendered it (a `@hydrate` waiting for its
 * trigger): the attributes, unless the branch selected writes them too, left alone then so that a resource is not loaded
 * again, and the classes, the declarations and the parts a branch names, before the other bindings of the element write
 * theirs. The ones only an expression gives (`class="{ kind() }"`) are removed with what the other bindings of the element
 * no longer give, from an element adopted late (see `STALE_REMOVAL`).
 *
 * @param element - The element.
 * @param context - The context the element is rendered in, or the one of the branch holding the conditional bindings.
 * @param conditionalBindings - The conditional bindings, not bound yet.
 * @throws The error of a condition.
 */
function removeServerBranches(element: Element, context: _Context, conditionalBindings: readonly RenderElementConditionalBinding[]): void {
  for (const conditionalBinding of conditionalBindings) {
    // The conditions read the variables through the scope of a branch (see `bindConditionalBindings`)
    const scope = _scope(context, EMPTY_LAYOUT);
    const selected = untracked(() => _selectBranch(conditionalBinding, scope));
    const kept = new Set<string>();
    if (selected) {
      forEachBranchAttribute(selected, ({ name }) => kept.add(name));
      removeServerBranches(element, scope, selected.conditionalBindings ?? []);
    }

    for (const branch of conditionalBinding.branches) {
      if (branch !== selected) {
        forEachBranchAttribute(branch, attribute => {
          const { name } = attribute;
          if (name === 'class' || name === 'style' || name === 'part') {
            removeServerStyling(element, attribute as _RenderStyling);
          } else if (!kept.has(name) && membersOf(element).hasAttribute(name)) {
            (attribute as RenderElementAttribute).unbind!(scope, element, attribute as RenderElementAttribute);
          }
        });
      }
    }
  }
}

/**
 * Calls a function with every attribute a branch of a conditional binding of an element may write, the ones of the
 * conditional bindings nested in it included.
 *
 * @param branch - The branch.
 * @param visit - The function.
 */
function forEachBranchAttribute(branch: RenderElementConditionalBinding['branches'][number], visit: (attribute: _RenderElementBinding) => void): void {
  branch.attributes?.forEach(visit);
  branch.conditionalBindings?.forEach(({ branches }) => branches.forEach(nested => forEachBranchAttribute(nested, visit)));
}

/**
 * Clears what a conditional binding applied: the directives of the branch stop while their element stays, which they
 * can tell (see {@link _leavingBranch}).
 *
 * @param scope - The context of the branch.
 */
function unbindBranch(scope: _Context): void {
  const previous = leavingBranch;
  leavingBranch = true;
  try {
    // Applied while the element of the server is adopted, it is unbound from it all the same (see `AttributeUnbinding`)
    if (HYDRATION && getNodeStrategy(scope) !== CREATE_NODES) {
      setNodeStrategy(scope, CREATE_NODES);
    }

    clear(scope);
  } finally {
    leavingBranch = previous;
  }
}

/**
 * Tells whether a conditional binding is clearing the branch it no longer applies, while its element stays: `true` only
 * while what the branch held stops (its directives, listeners and bindings). A directive undoing in its `onDestroy` what it wrote into its
 * element (the HTML of `@@innerHtml`) tells so a branch left from the element removed, or leaving with `onLeave`, which
 * keeps what it shows until it is gone, and from a hydration throwing, which leaves the DOM as it is.
 *
 * @returns `true` while a branch no longer applied is cleared.
 */
export function _leavingBranch(): boolean {
  return leavingBranch;
}

/**
 * Applies a branch of a conditional binding of an element: its attributes and its listeners at once, its directives once
 * the element is mounted.
 *
 * @param binding - The element.
 * @param context - The context of the branch.
 * @param branch - The branch.
 * @throws When no custom directive is registered for the selector of a directive.
 */
function bindElementBranch(binding: ElementBinding, context: _Context, branch: RenderElementConditionalBinding['branches'][number]): void {
  const { element } = binding;
  const { attributes, events, directives, styling } = branch;
  // A branch is a source of `class`, `style` and `part` that comes and goes, merged with the others by the state of the element
  if (styling) {
    _prepareBranchStyling(element, styling);
  }

  if (attributes?.length) {
    bindProperties(element, context, attributes);
  }

  if (events?.length) {
    bindEvents(element, context, events);
  }

  if (!directives?.length) {
    return;
  }

  // A branch selected later, once the element is mounted, applies its directives at once
  if (binding.mounted) {
    bindDirectives(element, context, directives);
  } else {
    const entry = [context, directives] as const;
    binding.pending ? binding.pending.push(entry) : binding.pending = [entry];
  }
}

/**
 * Applies a branch of a conditional binding of a directive: its properties, and its listeners on the element of the
 * directive.
 *
 * @param directive - The directive.
 * @param context - The context of the branch.
 * @param branch - The branch.
 */
function bindDirectiveBranch(directive: CustomDirective, context: _Context, branch: NonNullable<RenderElementDirective['conditionalBindings']>[number]['branches'][number]): void {
  const { attributes, events } = branch;
  if (attributes?.length) {
    bindProperties(directive, context, attributes);
  }

  if (events?.length) {
    bindEvents(directive.element, context, events);
  }
}

/**
 * Applies a list of directives to an HTML element: each directive is instantiated,
 * its properties are bound and its events listened to on the element, directly or
 * through its conditional bindings, then it is started.
 * The directive is disposed when the context is destroyed.
 * @param element - The element to apply the directives to.
 * @param context - The current template execution scope.
 * @param directives - The list of directives to apply to the element.
 * @throws When no custom directive is registered for a selector, or when the element is a component already declaring the directive as a host directive.
 */
function bindDirectives(element: Element, context: _Context, directives: readonly RenderElementDirective[]): void {
  // The directives of the template follow the host directives of the component (see `DIRECTIVE_ORDER`)
  const hostDirectives = element instanceof CustomElement ? element.hostDirectives.size : 0;
  for (let i = 0; i < directives.length; i++) {
    const descriptor = directives[i];
    const { selector, attributes, events, conditionalBindings, order } = descriptor;
    const Directive = _resolveDirective(descriptor, CUSTOM_DIRECTIVE_KIND, context);
    if (element instanceof CustomElement && element.hostDirectives?.has(Directive)) {
      throw new Error(`Directive ${typeof selector === 'string' ? `"${selector}"` : Directive.name} is applied more than once on <${element.localName}>: it is already a host directive of the component`);
    }

    // Elements rendered from a template are always HTML, SVG or MathML elements, all exposing the inline style of an HTMLElement
    const directive = new Directive();
    directive[SET_DIRECTIVE_ELEMENT] = element;
    directive[DIRECTIVE_ORDER] = hostDirectives + (order ?? 0);

    if (attributes?.length) {
      bindProperties(directive, context, attributes);
    }

    if (events?.length) {
      bindEvents(element, context, events);
    }

    if (conditionalBindings?.length) {
      bindConditionalBindings(context, conditionalBindings, directive, bindDirectiveBranch);
    }

    // Registered before connecting, so that `onDestroy` runs before the effects created in `onInit` are disposed
    addCleanup(context, new AppliedDirective(directive));
    _addAppliedDirective(element, directive);
    directive[DIRECTIVE_CONNECT](context);
    // The element has already rendered: the hook follows `onInit` at once
    directive[DIRECTIVE_AFTER_RENDER]();
  }
}

/**
 * Renders an element only while every structural directive applied to it allows it, see {@link _renderElement}.
 *
 * Places an anchor where the element belongs and a child context the element is rendered in, kept with the anchor in the
 * container of the element (see `CONTENT`, `POSITION`), then applies the structural directives, either directly or
 * through conditional bindings: each one is evaluated in an effect of its own, which keeps its last outcome. Finally
 * applies the first outcome, synchronously: the element is rendered, if it has to be, before the function returns.
 *
 * From then on an outcome that changes queues the update of the element among the effects (see `queueUpdate`), which
 * renders or destroys the element once its directives are evaluated, before the bindings of its content run. Queued once
 * however many outcomes change at the same time, e.g. when a branch is selected in place of another, it never creates or
 * destroys the element by an intermediate state.
 *
 * In the hydration of a component, the element the server rendered is adopted when the first outcome renders it too, and
 * when the outcome is asynchronous and still pending: the element follows the outcome once it settles.
 *
 * N.B. Deliberate, to save memory: one object for the element, holding the evaluation of its first structural directive
 * too (see `StructuralElement`), and one effect per directive, whose callback is a function of the module taking the
 * object (see `createEffect`). The outcomes are fields the update reads, queued by the effect changing one: not signals
 * a second effect of the element reads, with a signal listing them, which cost every element an effect, two signals and
 * three closures more. Do not go back to flags read by an effect, nor to closures.
 *
 * @param parentNode - The parent HTML element the element is rendered into.
 * @param context - The current template execution scope, owning the structural directives.
 * @param anchor - The node to insert the element before, or `null` to append it.
 * @param config - The element, applying structural directives.
 * @throws When no structural directive is registered for a selector.
 */
export function _renderStructuralElement(parentNode: Element, context: _Context, anchor: Comment | null, config: RenderElement): void {
  const { structuralDirectives, structuralConditionalBindings } = config;
  // The bindings of the element and of its children keep no slot: they keep their values in the sources of the elements
  enableStylingMerge();
  const block = getNodeStrategy(context).block(context, parentNode, anchor, 'structural', _SSR_MARKERS.structural, config.last, config.slot);
  const slot = containerSlot(context, config.container);
  context[slot + CONTENT] = _scope(context, STRUCTURAL_LAYOUT);
  context[slot + POSITION] = block.anchor ?? parentNode;
  const element: StructuralElement = { context, config, rendered: false, suspended: false, state: 'binding', directive: null, effect: null, evaluation: 0, outcome: true, others: null, dispose: disposeStructuralElement, suspend: suspendStructuralElement, resume: resumeStructuralElement, settle: settleStructuralElement };
  if (structuralDirectives?.length) {
    element.directive = createStructuralDirective(context, structuralDirectives[0]);
    element.outcome = undefined;
    element.effect = createEffect(evaluateStructural, undefined, element, element);
    bindStructuralDirectives(context, structuralDirectives, element, 1);
  }

  if (structuralConditionalBindings?.length) {
    bindConditionalBindings(context, structuralConditionalBindings, element, bindStructuralBranch);
  }

  addCleanup(context, element);
  element.state = 'idle';
  // A template renders untracked: no closure is created unless a computation is running around this one
  Signal.subtle.currentComputed()
    ? untracked(() => adoptStructuralElement(element, parentNode, block))
    : adoptStructuralElement(element, parentNode, block);
}

/**
 * Applies the first outcome of the structural directives of an element, which decides how the element is rendered:
 * adopted when the server rendered it too. An asynchronous outcome still pending keeps the one of the server, which is
 * no element when the element is not adopted.
 *
 * @param element - The element.
 * @param parentNode - The node the element is rendered into.
 * @param block - The block of the element, as the node strategy opened it.
 */
function adoptStructuralElement(element: StructuralElement, parentNode: Element, block: NodeBlock): void {
  const { context, config } = element;
  const nodeStrategy = getNodeStrategy(context);
  const elementContext = context[containerSlot(context, config.container) + CONTENT] as _Context;
  const rendered = element.rendered = checkRender(element) ?? block.marker === '1';
  swapNodeStrategy(elementContext, nodeStrategy.adopt(parentNode, block, rendered ? '1' : '0'));
  rendered && renderElement(parentNode, elementContext, block.anchor, config, HEADER, prepareElement, ELEMENT_DIRECTIVES);
  nodeStrategy.close(parentNode, block);
}

/**
 * Queues the update of an element one of whose structural directives changed its outcome, was applied or was removed,
 * unless one is queued already, its first outcome is not applied yet or the scope holding it was cleared. It takes the
 * place of the last directive applied: after the evaluations of the others, and before the bindings of what the element
 * renders, which it may destroy. While a branch applies one, not created yet, it follows what is queued.
 *
 * @param element - The element.
 */
function queueStructuralUpdate(element: StructuralElement): void {
  if (element.state === 'idle') {
    element.state = 'queued';
    queueUpdate(updateStructuralElement, element, (element.others?.at(-1) ?? element).effect?.order);
  }
}

/**
 * Renders an element, or destroys it, when the outcome of its structural directives is no longer the one it was
 * rendered or destroyed for: the update queued among the effects (see {@link queueStructuralUpdate}). Nothing computes
 * around it, so what it renders is tracked by nothing.
 *
 * @param element - The element.
 * @throws The error of the render of the element, which is cleared.
 */
function updateStructuralElement(element: StructuralElement): void {
  // The scope holding the element was cleared while the update was queued
  if (element.state === 'disposed') {
    return;
  }

  element.state = 'idle';
  const shouldRender = checkRender(element);
  // Undefined when the outcome of one of the structural directives is asynchronous and still pending
  if (shouldRender === undefined || shouldRender === element.rendered) {
    return;
  }

  element.rendered = shouldRender;
  const { context, config } = element;
  const slot = containerSlot(context, config.container);
  const elementContext = context[slot + CONTENT] as _Context;
  const position = context[slot + POSITION] as Node;
  // The element registered with `onLeave` leaves, while a new one may be inserted at the anchor
  clear(elementContext, true, context);
  if (shouldRender) {
    try {
      renderElement(blockParent(position) as Element, elementContext, blockAnchor(position), config, HEADER, prepareElement, ELEMENT_DIRECTIVES);
    } catch (error) {
      // Half of the element would stay, alive: the next outcome that changes renders it again
      element.rendered = false;
      clear(elementContext);
      throw error;
    }
  }

  if (context[slot + POSITION] === undefined) {
    // The scope holding the element was cleared by what it rendered: what it rendered since goes too
    clear(elementContext, false);
  } else if (element.suspended) {
    // Resumed with the component, as an element rendered before its suspension
    suspendScope(elementContext);
  }
}

/**
 * Stops the first structural directive of an element, and the updates of the element, when the scope holding it is
 * cleared (see `StructuralElement.dispose`): an outcome still pending no longer counts, and an update still queued
 * applies nothing.
 *
 * @param this - The element.
 */
function disposeStructuralElement(this: StructuralElement): void {
  this.state = 'disposed';
  this.evaluation++;
  this.effect?.dispose();
}

/**
 * Evaluates again the structural directives of an element queued to be, then updates the element if one changed its
 * outcome, before the queue does (see `StructuralElement.settle`): the update queued then finds nothing to do.
 *
 * @param this - The element.
 * @throws The error of a directive, or of the render of the element.
 */
function settleStructuralElement(this: StructuralElement): void {
  this.effect?.settle();
  this.others?.forEach(({ effect }) => effect?.settle());
  if (this.state === 'queued') {
    updateStructuralElement(this);
  }
}

/**
 * Suspends the evaluation of the first structural directive of an element, and what the element renders until it
 * resumes (see `StructuralElement.suspended`), as the component holding it is suspended.
 *
 * @param this - The element.
 */
function suspendStructuralElement(this: StructuralElement): void {
  this.suspended = true;
  suspendStructural.call(this);
}

/**
 * Resumes the evaluation of the first structural directive of an element, suspended by
 * {@link suspendStructuralElement}, then updates the element at once when its outcome changed.
 *
 * @param this - The element.
 * @throws The error of the evaluation, or of the render of the element.
 */
function resumeStructuralElement(this: StructuralElement): void {
  this.suspended = false;
  resumeStructural.call(this);
  // Before the bindings of what the element renders, whose turn comes with the containers
  settleStructuralElement.call(this);
}

/**
 * Suspends the evaluation of a structural directive, as the component holding the element is suspended (see
 * `suspendScope`): its effect stops watching, keeping the outcome it gave.
 *
 * @param this - The evaluation of the directive: the element for its first directive, or the run of another one.
 */
function suspendStructural(this: StructuralEvaluation): void {
  (this.effect as Effect | null)?.suspend();
}

/**
 * Resumes the evaluation of a structural directive, suspended by {@link suspendStructural}: its effect evaluates it
 * again at once when a signal it read changed meanwhile.
 *
 * @param this - The evaluation of the directive.
 * @throws The error of the evaluation.
 */
function resumeStructural(this: StructuralEvaluation): void {
  (this.effect as Effect | null)?.resume();
}

/**
 * Applies a branch of a conditional binding applying structural directives: its structural directives, which join the
 * ones of the element.
 *
 * @param element - The element.
 * @param context - The context of the branch.
 * @param branch - The branch.
 * @throws When no structural directive is registered for a selector.
 */
function bindStructuralBranch(element: StructuralElement, context: _Context, branch: RenderElementStructuralDirectiveConditionalBinding['branches'][number]): void {
  if (branch.structuralDirectives?.length) {
    bindStructuralDirectives(context, branch.structuralDirectives, element, 0);
  }
}

/**
 * Resolves the rendering outcome of the structural directives applied to an element: renders only when the outcome of
 * every one is `true`.
 *
 * @param element - The element.
 * @returns The first outcome, in the order the directives were applied, that is `false` or `undefined` (the latter
 * meaning an async directive is still pending); `true` when every outcome is `true`, and when no directive is applied.
 */
function checkRender(element: StructuralElement): boolean | undefined {
  if (element.outcome !== true) {
    return element.outcome;
  }

  if (element.others) {
    for (let i = 0; i < element.others.length; i++) {
      const { outcome } = element.others[i];
      if (outcome !== true) {
        return outcome;
      }
    }
  }

  return true;
}

/**
 * Creates a structural directive, binding its properties.
 *
 * @param context - The current template execution scope.
 * @param descriptor - The structural directive.
 * @returns The directive.
 * @throws When no structural directive is registered for the selector.
 */
function createStructuralDirective(context: _Context, descriptor: RenderElementStructuralDirective): StructuralDirective {
  const Directive = _resolveDirective(descriptor, StructuralDirective, context);
  const { attributes } = descriptor;
  const directive = new Directive();
  if (attributes?.length) {
    bindProperties(directive, context, attributes);
  }

  return directive;
}

/**
 * Applies a list of structural directives to an element besides the first one it declares: each directive is
 * instantiated and its properties are bound, then it joins the other ones of the element and its `shouldRender` is
 * evaluated inside an effect keeping its outcome. When the context is destroyed the effect is disposed and the
 * directive leaves the ones of the element.
 *
 * @param context - The current template execution scope.
 * @param structuralDirectives - The list of structural directives.
 * @param element - The element.
 * @param from - The index of the first directive of the list to apply.
 * @throws When no structural directive is registered for a selector.
 */
function bindStructuralDirectives(context: _Context, structuralDirectives: readonly RenderElementStructuralDirective[], element: StructuralElement, from: number): void {
  for (let i = from; i < structuralDirectives.length; i++) {
    const run: StructuralDirectiveRun = { element, directive: createStructuralDirective(context, structuralDirectives[i]), effect: null, evaluation: 0, outcome: undefined, dispose: disposeStructuralRun, suspend: suspendStructural, resume: resumeStructural };
    element.others = element.others ? element.others.concat(run) : [run];
    // A directive without an outcome yet neither renders nor destroys the element, which is told all the same
    queueStructuralUpdate(element);
    // Registered before its first evaluation, which may throw: clearing the branch takes it off the element all the same
    addCleanup(context, run);
    run.effect = createEffect(evaluateStructural, undefined, run, element);
  }
}

/**
 * Evaluates a structural directive, keeping its outcome: the callback of its effect (see
 * {@link _renderStructuralElement}).
 *
 * A synchronous outcome is kept as soon as it is evaluated, an asynchronous one once it settles, unless the directive
 * was evaluated again, or its context destroyed, in the meantime: until then the directive keeps its previous outcome,
 * which is `undefined` before the first one. A rejected outcome leaves it as it is.
 *
 * @param run - The evaluation of the directive.
 * @param element - The element the directive is applied to.
 */
function evaluateStructural(run: StructuralEvaluation, element: StructuralElement): void {
  const current = ++run.evaluation;
  const result = (run.directive as StructuralDirective).shouldRender();
  typeof result === 'boolean'
    ? setStructuralOutcome(run, element, result)
    : result.then(value => current === run.evaluation && setStructuralOutcome(run, element, value));
}

/**
 * Keeps the outcome of a structural directive, queueing the update of its element when it changes.
 *
 * @param run - The evaluation of the directive.
 * @param element - The element the directive is applied to.
 * @param outcome - The outcome.
 */
function setStructuralOutcome(run: StructuralEvaluation, element: StructuralElement, outcome: boolean): void {
  if (run.outcome !== outcome) {
    run.outcome = outcome;
    queueStructuralUpdate(element);
  }
}

/**
 * Stops a structural directive when the context applying it is cleared (see `StructuralDirectiveRun.dispose`): an
 * outcome still pending no longer counts, and the directive leaves the ones of its element, which is updated.
 *
 * @param this - The structural directive.
 */
function disposeStructuralRun(this: StructuralDirectiveRun): void {
  const { element } = this;
  const others = element.others as readonly StructuralDirectiveRun[];
  this.evaluation++;
  // No effect when its first evaluation threw
  disposeReporting(this.effect as Effect | null);
  element.others = others.length === 1 ? null : others.filter(other => other !== this);
  queueStructuralUpdate(element);
}

/**
 * Sets a literal attribute value on an HTML element.
 * E.g., `<div id="example"></div>`.
 *
 * @param _context - The current template execution scope.
 * @param target - The element to set the attribute on, or the directive to set the property on.
 * @param attribute - The attribute, whose value is the literal.
 * @throws When the name is the one of an input of the target, or the target is a directive.
 */
export function _setProperty(_context: _Context, target: Element | BindingHost, attribute: RenderElementAttribute): void {
  updateProperty(target, attribute, attribute.value);
}

/**
 * Sets a literal attribute the browser takes from a Trusted Types policy alone where the `Content-Security-Policy`
 * requires them, as `<iframe srcdoc="<p>a</p>">`, through the one of the templates (see `toTrustedAttribute`): the
 * developer wrote it. An element adopted from the HTML of the server holds it already, and is not written again. On an
 * element whose component or directives may write the attribute too, it is then given to what merges them, which finds it
 * written.
 *
 * N.B. Deliberate: the literals alone. A bound value goes through {@link _setExpressionProperty}, which gives the browser a
 * text it refuses there, whoever it comes from. Do not give this setter to an expression.
 *
 * @param _context - The current template execution scope.
 * @param target - The element.
 * @param attribute - The attribute, whose value is the literal.
 */
export function _setTrustedProperty(_context: _Context, target: Element | BindingHost, attribute: RenderElementAttribute): void {
  const { name, value } = attribute;
  const element = membersOf(target as Element);
  if (element.getAttribute(name) !== value) {
    element.setAttribute(name, toTrustedAttribute(name, value as string));
  }

  attribute.shared && writeTemplateAttribute(target as Element, attribute, value);
}

/**
 * Sets an attribute of an HTML element to the value of an expression reading nothing that can change, once: a literal,
 * e.g. `<div id="{ 'default' }"></div>`, `<div maxlength="{ 1 + 3 }"></div>`, or any expression on the server, which
 * reads every value once. It is the callback of the binding of {@link _setReactiveProperty} too.
 *
 * @param context - The current template execution scope, which the expression reads.
 * @param target - The element to set the attribute on, or the directive to set the property on.
 * @param attribute - The attribute, whose value is the expression.
 * @throws When the name is the one of an input of the target, or the target is a directive.
 */
export function _setExpressionProperty(context: _Context, target: Element | BindingHost, attribute: RenderElementAttributeTemplateValue): void {
  updateProperty(target, attribute, evaluate(attribute, context));
}

/**
 * Sets an attribute of an HTML element to the value of an expression, again whenever a signal or a variable of the
 * template it reads changes (see `_bindSite`), its callback being {@link _setExpressionProperty}. E.g.,
 * `<div id="{ mySignal() }"></div>`, `<td class="{ row.kind }"></td>`.
 *
 * @param context - The current template execution scope, which the expression reads and which disposes the binding.
 * @param target - The element to set the attribute on, or the directive to set the property on.
 * @param attribute - The attribute, whose value is the expression, and whose `reads` lists the variables of the template
 *   it reads, if any.
 * @throws When the name is the one of an input of the target, or the target is a directive.
 */
export function _setReactiveProperty(context: _Context, target: Element | BindingHost, attribute: RenderElementAttribute): void {
  _bindSite(context, attribute, target, _setExpressionProperty);
}

/**
 * Sets a literal input of a component, e.g. `<app-badge label="New" />`, by the name of its property: on an element
 * whose class is not defined yet the property is assigned, which `@Property` recovers once the class is defined.
 *
 * @param _context - The current template execution scope.
 * @param target - The element of the component.
 * @param attribute - The input, by the name of its property, whose value is the literal.
 * @throws When the target is a directive, or a component already constructed, not declaring the input.
 */
export function _setInput(_context: _Context, target: Element | BindingHost, attribute: RenderElementAttribute): void {
  _updateInput(target, attribute.name, attribute.value);
}

/**
 * Sets an input of a component bound to an expression reading nothing that can change, once, by the name of its property
 * (see {@link _setInput}): a literal, or any expression on the server, which reads every value once. It is the callback
 * of the binding of {@link _setReactiveInput} too.
 *
 * @param context - The current template execution scope, which the expression reads.
 * @param target - The element of the component.
 * @param attribute - The input, by the name of its property, whose value is the expression.
 * @throws When the target is a directive, or a component already constructed, not declaring the input.
 */
export function _setExpressionInput(context: _Context, target: Element | BindingHost, attribute: RenderElementAttributeTemplateValue): void {
  _updateInput(target, attribute.name, evaluate(attribute, context));
}

/**
 * Sets an input of a component bound to an expression, by the name of its property, again whenever a signal or a
 * variable of the template it reads changes (see {@link _setInput} and `_bindSite`), its callback being
 * {@link _setExpressionInput}.
 *
 * @param context - The current template execution scope, which the expression reads and which disposes the binding.
 * @param target - The element of the component.
 * @param attribute - The input, by the name of its property, whose value is the expression, and whose `reads` lists the
 *   variables of the template it reads, if any.
 * @throws When the target is a directive, or a component already constructed, not declaring the input.
 */
export function _setReactiveInput(context: _Context, target: Element | BindingHost, attribute: RenderElementAttribute): void {
  _bindSite(context, attribute, target, _setExpressionInput);
}

/**
 * Removes an attribute from an HTML element, when the branch binding it is no longer selected: an attribute merged with
 * the directives and the component writing it gets back the value of the sources below (see `removeTemplateAttribute`).
 *
 * @param _context - The current template execution scope.
 * @param element - The element to remove the attribute from.
 * @param attribute - The attribute to remove.
 */
export function _removeAttribute(_context: _Context, element: Element, attribute: RenderElementAttribute): void {
  removeTemplateAttribute(element, attribute);
}

/**
 * Resets an input of a custom element or of a directive to the default value declared by its `@Property`,
 * evaluated where the property is declared. On an element without such a property, e.g. a custom element
 * not defined yet, the value assigned to the property and the attribute are removed.
 *
 * @param _context - The current template execution scope.
 * @param target - The element or the directive whose input is reset.
 * @param attribute - The input, by the name of its property.
 * @throws When the target is a directive, or a component already constructed, not declaring the input.
 */
export function _resetProperty(_context: _Context, target: Element | BindingHost, attribute: RenderElementAttribute): void {
  const { name } = attribute;
  const input = inputOf(target, name, true);
  if (input) {
    input.reset(INPUT_SIGNAL_SET_SYMBOL);
    return;
  }

  const element = target as Element;
  delete (element as unknown as Record<string, unknown>)[name];
  membersOf(element).removeAttribute(name);
}

/**
 * Sets a literal input a host directive of a component exposes, by the name it is exposed with: into the input of the
 * instance of the directive, without going through the element. On an element whose class is not defined yet the value
 * is kept apart from the element, which takes it once it is constructed.
 *
 * @param _context - The current template execution scope.
 * @param element - The element of the component.
 * @param attribute - The input, by the name it is exposed with, whose value is the literal.
 */
export function _setExposedInput(_context: _Context, element: Element, attribute: RenderElementAttribute): void {
  _updateExposedInput(element, attribute.name, attribute.value);
}

/**
 * Sets an input a host directive of a component exposes bound to an expression reading nothing that can change, once
 * (see {@link _setExposedInput}). It is the callback of the binding of {@link _setReactiveExposedInput} too.
 *
 * @param context - The current template execution scope, which the expression reads.
 * @param element - The element of the component.
 * @param attribute - The input, by the name it is exposed with, whose value is the expression.
 */
export function _setExpressionExposedInput(context: _Context, element: Element, attribute: RenderElementAttributeTemplateValue): void {
  _updateExposedInput(element, attribute.name, evaluate(attribute, context));
}

/**
 * Sets an input a host directive of a component exposes bound to an expression, again whenever a signal or a variable
 * of the template it reads changes (see {@link _setExposedInput} and `_bindSite`), its callback being
 * {@link _setExpressionExposedInput}.
 *
 * @param context - The current template execution scope, which the expression reads and which disposes the binding.
 * @param element - The element of the component.
 * @param attribute - The input, by the name it is exposed with, whose value is the expression, and whose `reads` lists
 *   the variables of the template it reads, if any.
 */
export function _setReactiveExposedInput(context: _Context, element: Element, attribute: RenderElementAttribute): void {
  _bindSite(context, attribute, element, _setExpressionExposedInput);
}

/**
 * Resets an input a host directive of a component exposes to the default value the directive declares, when the branch
 * binding it is no longer the selected one: on an element whose class is not defined yet, the value kept for it is
 * dropped.
 *
 * @param _context - The current template execution scope.
 * @param element - The element of the component.
 * @param attribute - The input, by the name it is exposed with.
 */
export function _resetExposedInput(_context: _Context, element: Element, attribute: RenderElementAttribute): void {
  element instanceof CustomElement ? _exposedInputOf(element, attribute.name).reset(INPUT_SIGNAL_SET_SYMBOL) : _dropPendingInput(element, attribute.name);
}

/**
 * Updates an input a host directive of a component exposes: into the input of the instance of the directive once the
 * element is constructed, otherwise kept apart from the element until it is (see `_keepPendingInput`).
 *
 * @param element - The element of the component.
 * @param name - The name the input is exposed with.
 * @param value - The new value.
 */
export function _updateExposedInput(element: Element, name: string, value: unknown): void {
  element instanceof CustomElement ? _exposedInputOf(element, name).set(value, INPUT_SIGNAL_SET_SYMBOL) : _keepPendingInput(element, name, value);
}

/**
 * Computes the value of an attribute bound to an expression, calling the function of the module of the template with
 * the component as `this` and the context.
 *
 * @param attribute - The attribute, whose value is the expression.
 * @param context - The context the binding lives in.
 * @returns The value.
 */
function evaluate(attribute: RenderElementAttributeTemplateValue, context: _Context): unknown {
  return attribute.value.call(context[COMPONENT], context);
}

/**
 * Updates an input of a component or of a directive: when the class of the component is defined the value is set into
 * the input signal, otherwise it is kept in an own property of the element, which `@Property` recovers once the class
 * is defined. The property is defined, never assigned: an input named like a property of the native element (`title`,
 * `hidden`, `id`, the `type` of a customized built-in) would run its setter, which writes the attribute and creates no
 * own property, so the input kept its default and the attribute stayed. The setters of the inputs of the templates and `renderToString` of `@xaendar/ssr` set inputs through it,
 * so they check the names the same way (see `inputOf`).
 *
 * @param target - The element of the component, or the directive.
 * @param name - The name of the property of the input.
 * @param newValue - The new value.
 * @throws When the target is a directive, or a component already constructed, not declaring the input.
 */
export function _updateInput(target: Element | BindingHost, name: string, newValue: unknown): void {
  const input = inputOf(target, name, true);
  input
    ? input.set(newValue, INPUT_SIGNAL_SET_SYMBOL)
    : Object.defineProperty(target, name, { value: newValue, writable: true, enumerable: true, configurable: true });
}

/**
 * Updates an attribute of an HTML element, only when the value differs from the one the element holds, as an element
 * adopted from the HTML of the server does: the value is written as `@HostAttribute` writes it (see `_attributeValue`),
 * `null` and `undefined` having no opinion, which removes it, or gives it back to the directives and the component
 * writing it too (see `writeTemplateAttribute`).
 *
 * An input is never written by it: the compiler binds the inputs it knows through the setters of the inputs, so an
 * input found here is one it did not recognize, e.g. the name of the property of an input declaring an alias.
 * @param target - The HTML element whose attribute is being updated.
 * @param attribute - The attribute.
 * @param newValue - The new value to set for the attribute.
 * @throws When the name of the attribute is the one of an input of the target, or the target is a directive.
 */
function updateProperty(target: Element | BindingHost, attribute: RenderElementAttribute, newValue: unknown): void {
  const { name } = attribute;
  // The compiler binds the inputs it knows through their setters: checked in development only
  if (DEV_MODE && inputOf(target, name, false)) {
    throw new Error(`"${name}" is an input of ${target.constructor.name}, bound as an attribute: an input declaring an alias is bound by its alias, and the attribute of the element is written with attr.${name}`);
  }

  writeTemplateAttribute(target as Element, attribute, newValue);
}

/**
 * Returns the InputSignal backing the property `name` of an HTML element or of a directive, `null` when no InputSignal
 * backs it, as for an attribute of an element. `name` is the one of the property, never an alias, which the compiler
 * resolves.
 *
 * It is the one check of the names the inputs are set by: the templates, `createComponent` and `renderToString` set
 * them through the setters of the inputs, which ask for an input (`input`), so a name that is not an input of a
 * directive, or of a component already constructed, is rejected the same way by all of them. An element whose class is
 * not a component constructed yet gets the value as an own property instead: a custom element not defined yet, whose
 * `@Property` takes it once the class is defined. The attributes ask whether the name is an
 * input of the element, which a component may well not have.
 *
 * @param target - The HTML element or the directive owning the property.
 * @param name - The name of the property.
 * @param input - Whether an input is being set, which a component already constructed must declare.
 * @returns The InputSignal, `null` for an element without it.
 * @throws When the target is a directive not declaring the property, or a component already constructed not declaring
 *   the input set.
 */
function inputOf(target: Element | BindingHost, name: string, input: boolean): SettableInputSignal | undefined {
  const property = (target as unknown as Record<string, unknown>)[name];
  if (property && isInputSignal(property)) {
    return property;
  }

  if (DIRECTIVE_CONNECT in target || target instanceof StructuralDirective || (input && target instanceof CustomElement)) {
    throw new Error(`${target.constructor.name} does not declare a property named "${name}"`);
  }
}
