import { keys } from '@xaendar/common';
import { looksUpThrough, lookUpFrom, membersOf } from '@xaendar/internals/dom';
import { untracked } from '@xaendar/reactivity';
import type { Constructor, Function, NoArgsFunction } from '@xaendar/types';
import { _CREATED_ATTRIBUTE, BEFORE_MOUNT, CREATION, HEADER, INTERNAL_ALIAS_TO_ATTRIBUTE, INTERNAL_EVENTS, IS_SUSPENDED } from '../../costants';
import { CreatedComponent } from '../../models/created-component/created-component';
import type { CustomDirective } from '../../models/custom-directive/custom-directive';
import { CustomElement } from '../../models/custom-element/custom-element';
import type { _Context } from '../../types/context.type';
import { BindableEvents } from '../../types/create-component/bindable-events.type';
import { BindableProperties } from '../../types/create-component/bindable-properties.type';
import { BindingGroup } from '../../types/create-component/binding-group.type';
import type { Bindings } from '../../types/create-component/bindings.type';
import type { ComponentRef } from '../../types/create-component/component-ref.type';
import type { CreateComponentOptionsWithOptionalTarget } from '../../types/create-component/create-component-options-with-optional-target.type';
import type { ExposableBindings } from '../../types/create-component/exposable-bindings.type';
import type { ExposedEventListener } from '../../types/create-component/exposed-event-listener.type';
import type { TemplateHandler } from '../../types/template-handler.type';
import { ClaimNodes, CREATED_NODES } from '../claim-nodes/claim-nodes.util';
import { _scope, addOwnCleanup, clear, ELEMENT_LAYOUT, getNodeStrategy, setNodeStrategy } from '../context/context.util';
import { CREATE_NODES } from '../create-nodes/create-nodes.util';
import { DEV_MODE } from '../dev-mode/dev-mode.util';
import { getWebComponentMetadata } from '../get-metadata/get-metadata.util';
import { getExtendedTagName, getSelector } from '../get-selector/get-selector.util';
import { resolveHostDirectives } from '../host-directive-hooks/host-directive-hooks.util';
import { setAdopted } from '../hydrating-components/hydrating-components.util';
import { HYDRATION } from '../hydration-flag/hydration-flag.util';
import { _toPropertyName } from '../input-names/input-names.util';
import { _removeNode } from '../node-removal/node-removal.util';
import { _renderDirectiveElement, _resetExposedInput, _resetProperty, _setReactiveExposedInput, _setReactiveInput, _updateExposedInput, _updateInput } from '../render-element/render-element.util';
import { _assertRequiredInputs } from '../required-inputs/required-inputs.util';
import { enterTryScope, suspendTryScope } from '../try-scope/try-scope.util';

/**
 * What binds the inputs of a component `createComponent` creates, for the error of a required input left out.
 */
const REQUIRED_INPUTS_BINDER = 'a group without condition of createComponent';

/**
 * Creates a component and appends it to the target, binding its inputs and its events, applying directives to it and appending the
 * content to it, as a template does for the tag of the component: the inputs are set before the element is mounted, so that its `onInit`
 * reads them, the directives are applied and the content appended once it is. Implements `createComponent`, which resolves the owner
 * and the target.
 *
 * What is bound to the component belongs to the context of its owner, so it is cleared along with it; `destroy` clears it earlier, and
 * so does the framework destroying the component with the nodes around it (see `CreatedComponent`). Without owner nothing else holds
 * it: the component lives until then.
 * Neither the creation nor the destruction is tracked by an effect it is called in.
 *
 * A component the server rendered in the target, created there by a directive, is adopted instead (see
 * {@link claimCreated}): its inputs are bound to the element in place, whose hydration starts as it is mounted.
 *
 * @param owner - Returns the current context of the component or of the directive creating the component, `null` for a component
 *   created outside of them, bound to no lifecycle.
 * @param component - The class of the component, decorated with `@WebComponent`.
 * @param options - The target the component is appended to, the groups of its inputs and of its events, the directives applied to it and its content.
 * @param creator - The component or the directive `owner` is the context of: suspended already, the component created is suspended at once.
 * @returns The element of the component, along with the function destroying it.
 * @throws When the class is not decorated with `@WebComponent`, when an input is bound by more than one group, when a required input
 * of the component or of a directive is not bound by a group without condition, when a directive is not a custom
 * directive, when it is already a host directive of the component, when the scope given does not hold the component, or
 * when no scope is given and another class holds its selector globally.
 */
export function _createComponent<
  Component extends CustomElement, 
  Directives extends readonly CustomDirective[]
>(owner: NoArgsFunction<_Context> | null, component: Constructor<Component>, options: CreateComponentOptionsWithOptionalTarget<Component, Directives> & { target: Element }, creator?: CustomDirective | CustomElement): ComponentRef<Component> {
  const { scope } = options;
  // A component of a scope is created under the name the scope gives it, which may differ from its selector
  const scopedName = scope ? scope.registry.getName(component) : undefined;
  if (scope && !scopedName) {
    throw new Error(`${component.name} is not an element of scope "${scope.name}": add it to the elements of createScope('${scope.name}', …)`);
  }

  const selector = scopedName ?? getSelector(component);
  // `@WebComponent` leaves a selector to the class holding it already: the global element would be one of that class
  const defined = scope ? undefined : customElements.get(selector);
  if (defined && defined !== component) {
    throw new Error(`<${selector}> is an element of ${defined.name}, which defined it first: create ${component.name} through a scope holding it, createComponent(${component.name}, { scope, … })`);
  }

  // A customized built-in element is created with the tag it extends, and its selector as `is`: none is in a scope
  const extended = scope ? undefined : getExtendedTagName(component);
  const bindings = collectBindings(component, options.properties, options.events);
  const entries = options.directives;

  if (entries?.length) {
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (typeof entry === 'function') {
        _assertRequiredInputs(entry, undefined, REQUIRED_INPUTS_BINDER);
        bindings.directives.push({ selector: entry });
        continue;
      }

      const { attributes, events, conditionalBindings } = collectBindings(entry.directive, entry.properties, entry.events);
      const directive = { 
        selector: entry.directive, 
        attributes, 
        events, 
        conditionalBindings 
      };
      
      entry.condition
        ? bindings.conditionalBindings.push({ branches: [{ condition: entry.condition, attributes: [], events: [], conditionalBindings: [], directives: [directive] }] })
        : bindings.directives.push(directive);
    }
  }

  // A component is out of the @try whose content renders meanwhile, unless the content created its owner: without owner,
  // or for one outside of it, it belongs to no lifecycle the @try holds, which would destroy it when a later part of the
  // content throws. Its errors are then reported, as the ones of a component other code inserts
  const ownerContext = owner ? owner() : null;
  const tryScope = suspendTryScope(ownerContext);
  // The root of the component's own bindings: it is never a scope of identifiers, only the owner of their cleanup
  const context = _scope(null, ELEMENT_LAYOUT);
  // Held by the owner, when there is one, before the render, so that what a render failing halfway leaves is cleared along with the owner
  const host = creator instanceof CustomElement ? creator : creator?.element;
  const created = new CreatedComponent(context, owner, host);
  if (ownerContext !== null) {
    addOwnCleanup(ownerContext, created);
  }

  const { attributes, events, conditionalBindings, directives } = bindings;
  let element!: Component;
  const served = HYDRATION && claimCreated(options.target, context, ownerContext);
  try {
    untracked(() => {
      // Held before it is mounted: the code its first render runs may destroy it
      _renderDirectiveElement(options.target, context, null, { tagName: extended ?? selector, is: extended && selector, scope, attributes, events, conditionalBindings, directives, slot: HEADER }, node => {
        created.hold(element = node as Component);
        if (DEV_MODE) {
          (options as { readonly [BEFORE_MOUNT]?: (element: Element) => void })[BEFORE_MOUNT]?.(element);
        }

        // Elsewhere in the page, as a toast in the body, it finds the services of its owner, from its connection on. The
        // place of a target out of the document is not known yet: it is left to the tree it will be in
        if (host && membersOf(options.target).isConnected && !looksUpThrough(options.target, host)) {
          lookUpFrom(element, host);
        }
      });
      // Appended once the directives are applied, as a template renders the children of a tag: they are not tracked, so they stay in the element
      if (options.content?.length) {
        membersOf(element).append(...options.content);
      }
    });
  } finally {
    if (HYDRATION && served) {
      // What its bindings render from now on is created, and its nodes are removed with it
      setNodeStrategy(context, CREATE_NODES);
      setAdopted(null);
      if (served !== element) {
        _removeNode(options.target, served);
      }
    }

    enterTryScope(tryScope);
  }

  if (element[CREATION] !== created) {
    // Destroyed as it was created, alone or with its owner: the directives applied to it since go too
    clear(context, false);
  } else if (creator?.[IS_SUSPENDED]()) {
    // Created by code resuming after an `await`, once its owner is out of the document: it waits for it to resume
    created.suspend();
  }

  return createReference(element, created);
}

/**
 * Prepares the adoption of the component the server rendered in the target of `createComponent`, created there by a
 * directive (see `_CREATED_ATTRIBUTE`): the element is the next node of the context, which renders another one before it,
 * with the warning of any mismatch, when the server rendered another component. Several components created in one
 * target are adopted in their order.
 *
 * The first and the last element of the target tell whether any is left, so that creating a component in a target
 * holding many costs the same: the ones adopted come first, and what other code appended meanwhile comes last. The
 * hydration of the target, if it goes on, keeps the component created in it (see `CREATED_NODES`).
 *
 * @param target - The target.
 * @param context - The context rendering the component.
 * @param owner - The context of the owner, if any: while it hydrates, the component is adopted as the ones of its template
 *   are, so that in the content of a `@hydrate` it does not wait for a trigger of its own, and what changed meanwhile is
 *   rendered again without a warning.
 * @returns The element the server rendered, `null` when none is left to adopt.
 */
function claimCreated(target: Element, context: _Context, owner: _Context | null): Element | null {
  CREATED_NODES.first = firstCreated;
  const { firstElementChild, lastElementChild, localName } = membersOf(target);
  if (!isCreatedByServer(firstElementChild) && !isCreatedByServer(lastElementChild)) {
    return null;
  }

  let served = firstElementChild!;
  while (!isCreatedByServer(served)) {
    served = membersOf(served).nextElementSibling!;
  }

  membersOf(served).removeAttribute(_CREATED_ATTRIBUTE);
  const running = owner && getNodeStrategy(owner);
  const strategy = running instanceof ClaimNodes ? running : new ClaimNodes(localName);
  strategy.startAt(target, served);
  setNodeStrategy(context, strategy);
  return served;
}

/**
 * Finds the first of the components at the end of a node that `createComponent` created (see `CREATED_NODES`).
 *
 * @param parentNode - The node.
 * @returns The element of the component, `null` when the last child is none.
 */
function firstCreated(parentNode: Node): Node | null {
  let first: Node | null = null;
  for (let node = membersOf(parentNode).lastChild; (node as Partial<CustomElement> | null)?.[CREATION]; node = membersOf(node!).previousSibling) {
    first = node;
  }

  return first;
}

/**
 * Tells whether an element is a component a directive created on the server, not adopted yet.
 *
 * @param element - The element, if any.
 * @returns `true` when it is.
 */
function isCreatedByServer(element: Element | null): boolean {
  return !!element && membersOf(element).hasAttribute(_CREATED_ATTRIBUTE);
}

/**
 * Creates the reference of a component created.
 *
 * N.B. Deliberate, to save memory: `destroy` is created here, where it closes over the component alone, instead of in
 * {@link _createComponent}, whose closures share one scope: the reference, kept as long as the component, would hold the
 * options too, with the content and the bindings given. Do not inline it.
 *
 * @param element - The element of the component.
 * @param created - What holds the component.
 * @returns The reference.
 */
function createReference<Component extends CustomElement>(element: Component, created: CreatedComponent): ComponentRef<Component> {
  return { element, destroy: () => untracked(() => created.destroy()) };
}

/**
 * Sets once the inputs `createComponent` gives a component, or a directive applied to it, as the server does, which renders nothing reactive: the
 * groups without condition, and the ones whose condition holds. The names are checked as in the browser (an input bound
 * twice, by the name of its property while it declares an alias, a required one left out, a name that is no input).
 *
 * @param element - The element of the component, or the directive.
 * @param component - The class of the component, or of the directive.
 * @param properties - The groups of inputs, as `createComponent` takes them.
 * @throws As `createComponent`, for the inputs.
 */
export function _setCreatedInputs<Component extends CustomDirective | CustomElement>(element: Component, component: Constructor<Component>, properties: CreateComponentOptionsWithOptionalTarget<Component>['properties']): void {
  const { attributes, conditionalBindings } = collectBindings(component, properties, undefined);
  setInputsOnce(element, attributes);
  for (let i = 0; i < conditionalBindings.length; i++) {
    const branch = conditionalBindings[i].branches[0];
    if ((branch.condition as NoArgsFunction<unknown>)()) {
      setInputsOnce(element, branch.attributes);
    }
  }
}

/**
 * Sets inputs to the values their getters give now (see {@link _setCreatedInputs}).
 *
 * @param element - The element of the component, or the directive.
 * @param attributes - The inputs, with the getters of their values.
 */
function setInputsOnce(element: CustomDirective | CustomElement, attributes: readonly Bindings['attributes'][number][]): void {
  for (let i = 0; i < attributes.length; i++) {
    const { name, value, setter } = attributes[i];
    const read = (value as NoArgsFunction<unknown>)();
    setter === _setReactiveExposedInput ? _updateExposedInput(element as Element, name, read) : _updateInput(element, name, read);
  }
}

/**
 * Collects the bindings of the component element, or of a directive, from the groups of its inputs and of its events: the bindings of a group
 * without a condition are applied as long as the component lives, the ones of a group with a condition become an `@if` with a single branch,
 * whose inputs go back to their default value once it is no longer selected.
 * @param target - The class of the component or of the directive, whose required inputs must be bound by a group without condition.
 * @param properties - The groups of inputs, by the name they are bound with: their alias, when they declare one, or the
 *   name an input of a host directive of the component is exposed with, set into the directive. The ones of a directive,
 *   which exposes nothing, fit too, since their names are a subset.
 * @param events - The groups of events, by name, the ones the host directives of the component expose included.
 * @returns The bindings collected.
 * @throws When an input is bound by more than one group, or by the name of its property while it declares an alias, or a required input
 * is not bound by a group without condition.
 */
function collectBindings<Target extends CustomElement | CustomDirective>(target: { name: string }, properties: BindingGroup<ExposableBindings<BindableProperties<Target>, NoArgsFunction<unknown>>>[] | undefined, events: BindingGroup<ExposableBindings<BindableEvents<Target>, ExposedEventListener>>[] | undefined): Bindings {
  const bindings: Bindings = { attributes: [], events: [], conditionalBindings: [], directives: [] };
  // A group unbinding an input resets it to its default value, even if another group still binds it
  const bound = new Set<string>();
  // The inputs bound as long as the component lives, the only ones a required input can be bound by
  const alwaysBound = new Set<string>();

  if (properties?.length) {
    const exposedInputs = resolveHostDirectives(target).inputs;
    for (let i = 0; i < properties.length; i++) {
      const group = properties[i];
      const { attributes } = group.condition ? addBranch(bindings, group.condition) : bindings;
      const names = keys(group);
      for (let j = 0; j < names.length; j++) {
        const name = names[j];
        if (name === 'condition') {
          // Bound as `condition`, an input could not be told from the condition of the group
          if (DEV_MODE && (Object.hasOwn(getWebComponentMetadata(target)?.[INTERNAL_ALIAS_TO_ATTRIBUTE] ?? {}, name) || exposedInputs?.[name])) {
            throw new Error(`${target.name} declares an input bound as "condition", which createComponent reads as the condition of its group: give the input an alias to bind it`);
          }

          continue;
        }

        // An input a host directive exposes is set into the directive by the name it is exposed with
        const exposed = !!exposedInputs?.[name];
        // Bound by its alias, set by the name of its property
        const property = exposed ? name : _toPropertyName(target, name);
        // The mistakes of the code calling it are checked in development only
        if (DEV_MODE && bound.has(property)) {
          throw new Error(`Property "${name}" is bound by more than one group`);
        }

        bound.add(property);
        const attribute: Bindings['attributes'][number] = {
          name: property,
          // A getter of any value for a name the class does not declare: TypeScript cannot resolve the type of a member of a generic target
          value: group[name] as unknown as NoArgsFunction<unknown>,
          setter: exposed ? _setReactiveExposedInput : _setReactiveInput
        };

        group.condition ? attribute.unbind = exposed ? _resetExposedInput : _resetProperty : alwaysBound.add(property);

        attributes.push(attribute);
      }
    }
  }

  _assertRequiredInputs(target, alwaysBound, REQUIRED_INPUTS_BINDER);

  if (events?.length) {
    for (let i = 0; i < events.length; i++) {
      const group = events[i];
      const { events: listeners } = group.condition ? addBranch(bindings, group.condition) : bindings;
      const names = keys(group);
      for (let j = 0; j < names.length; j++) {
        const name = names[j];
        // The names of the events of change of the models are template literals, which do not index the group as they are
        const listener = group[name as keyof typeof group];
        // Named `condition`, an event could not be told from the condition of the group
        if (DEV_MODE && name === 'condition' && getWebComponentMetadata(target)?.[INTERNAL_EVENTS]?.has(name)) {
          throw new Error(`${target.name} declares an event named "condition", which createComponent reads as the condition of its group: listen to it with addEventListener`);
        }

        if (name !== 'condition' && typeof name === 'string' && listener) {
          listeners.push({ name, handler: toTemplateHandler(listener as Function<[event: Event], unknown>) });
        }
      }
    }
  }

  return bindings;
}

/**
 * Adapts a listener given to `createComponent`, which receives the event, to the handler of a template, which receives
 * the context first (see `TemplateHandler`): the listener is called with the element as `this`, as `addEventListener`
 * calls it.
 *
 * @param listener - The listener.
 * @returns The handler.
 */
function toTemplateHandler(listener: Function<[event: Event], unknown>): TemplateHandler {
  return (_context, event) => listener.call(event.currentTarget, event);
}

/**
 * Adds to the bindings an `@if` with a single branch, holding the bindings applied while the condition holds.
 * @param bindings - The bindings to add the `@if` to.
 * @param condition - The condition the branch is selected with.
 * @returns The bindings of the branch, still empty.
 */
function addBranch(bindings: Bindings, condition: NoArgsFunction<boolean>): Pick<Bindings, 'attributes' | 'events'> {
  const branch: Bindings = { attributes: [], events: [], conditionalBindings: [], directives: [] };
  bindings.conditionalBindings.push({ branches: [Object.assign(branch, { condition })] });
  return branch;
}
