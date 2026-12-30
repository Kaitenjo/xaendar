import { keys } from '@xaendar/common';
import { describeInvalidScopeName } from '@xaendar/internals';
import type { Constructor } from '@xaendar/types';
import { COMPONENT, DIRECTIVE_CONNECT, INITIALIZE, INTERNAL_EXTENDS } from '../../costants';
import type { CustomDirective } from '../../models/custom-directive/custom-directive';
import type { CustomElement } from '../../models/custom-element/custom-element';
import { StructuralDirective } from '../../models/structural-directive/structural-directive';
import type { QueryMatcher } from '../../signals/types/query-matcher.type';
import type { _Context } from '../../types/context.type';
import type { ElementScopeOptions } from '../../types/element-scope/element-scope-options.type';
import type { ElementScope } from '../../types/element-scope/element-scope.type';
import { _getDirective } from '../directive-registry/directive-registry.util';
import { DEV_MODE } from '../dev-mode/dev-mode.util';
import { getWebComponentMetadata } from '../get-metadata/get-metadata.util';

/**
 * The scopes created, by name: the hydration finds the scope of an element the server created in one by the name the
 * server wrote on it (see `_SCOPE_ATTRIBUTE`).
 */
const scopes = new Map<string, ElementScope>();

/**
 * The scope of each registry `createScope` created: the template of a component created in a scope finds it from the
 * registry of its element.
 */
const registryScopes = new WeakMap<CustomElementRegistry, ElementScope>();

/**
 * Whether a scope exists: until then, the elements and the directives of the templates never look for one.
 *
 * N.B. Deliberate, for speed: an application without scopes, nearly every one, pays one test of a boolean per element
 * and per directive, instead of reading the registry of the component and looking it up. Do not drop it.
 */
let scoped = false;

/**
 * The names the scopes give each class of a component, whether it is defined globally too.
 */
const scopedNames = new WeakMap<Constructor<HTMLElement>, Set<string>>();

/**
 * Finds the elements of a component among the scopes, once one exists (see {@link matchInScopes}).
 *
 * N.B. Deliberate, to keep the bundles small: set by `createScope`, so that an application with queries and no scope
 * does not bundle it.
 */
let matchComponent: typeof matchInScopes | undefined;

/**
 * Creates a scope of elements and directives, so that an application uses two libraries, or two versions of one,
 * declaring the same selector: the one defined globally keeps it, the other one is defined in the scope, whose name the
 * templates write before the tag or the selector, after importing the scope. The class of a component defined globally
 * under another selector, or the one whose selector another class took (see `@WebComponent`), is defined all the same.
 *
 * The components of the scope are defined, under the names given, in a registry of their own
 * (`CustomElementRegistry`). A component created in a scope renders its template in it: the tags and the selectors the
 * scope holds are the ones of the scope, the other ones the global ones.
 *
 * @example
 * ```ts
 * import { createScope } from '@xaendar/core';
 * import { AcmeButton, TooltipDirective } from '@acme/ui-v1';
 *
 * export const legacy = createScope('legacy', {
 *   directives: { tooltip: TooltipDirective },
 *   elements: { 'acme-button': AcmeButton }
 * });
 * ```
 *
 * ```html
 * @import { legacy } from '../scopes.ts'
 *
 * <legacy:acme-button @@legacy:tooltip="Saved">Save</acme-button>
 * ```
 *
 * @param name - The name of the scope, which the templates write before the tag or the selector: a letter, then
 *   letters, digits, `-` and `_`.
 * @param options - The components and the directives of the scope, by the names the templates use them with.
 * @returns The scope.
 * @throws When the name is invalid, when the browser has no scoped registries (`CustomElementRegistry` constructed
 *   with `initialize`), when an element is not a component or extends a native element, when a name is not a valid
 *   custom element name, and when a directive is neither a custom nor a structural directive.
 */
export function createScope(name: string, options: ElementScopeOptions): ElementScope {
  const invalid = describeInvalidScopeName(name);
  if (invalid) {
    throw new Error(invalid);
  }

  if (typeof CustomElementRegistry !== 'function' || typeof CustomElementRegistry.prototype.initialize !== 'function') {
    throw new Error(`createScope('${name}') needs the scoped custom element registries, which this browser lacks: load the polyfill @webcomponents/scoped-custom-element-registry before the application`);
  }

  const registry = new CustomElementRegistry();
  const { elements, directives } = options;
  if (elements) {
    const tagNames = keys(elements);
    for (let i = 0; i < tagNames.length; i++) {
      const tagName = tagNames[i];
      const Component = checkElement(name, tagName, elements[tagName]);
      registry.define(tagName, Component);
      scopedNames.set(Component, (scopedNames.get(Component) ?? new Set()).add(tagName));
    }
  }

  let scopeDirectives: Map<string, Constructor<CustomDirective | StructuralDirective>> | undefined;
  if (directives) {
    const selectors = keys(directives);
    for (let i = 0; i < selectors.length; i++) {
      const selector = selectors[i];
      (scopeDirectives ??= new Map()).set(selector, checkDirective(name, selector, directives[selector]));
    }
  }

  if (DEV_MODE && scopes.has(name)) {
    console.warn(`Scope "${name}" is created again and replaces the one created before: the development server evaluates its module again when it changes, while two scopes of an application named alike are an error, the elements adopted from the HTML of the server finding their scope by its name`);
  }

  const scope: ElementScope = Object.freeze({ name, registry, directives: scopeDirectives });
  scopes.set(name, scope);
  registryScopes.set(registry, scope);
  scoped = true;
  matchComponent = matchInScopes;
  return scope;
}

/**
 * Checks, in development, that the components and the directives a template uses without a scope are the classes it
 * imports: a class whose selector another one took is not defined globally (see `@WebComponent`), and the template
 * would create the other one without a word, as when it imports the new version of a library while the old one, loaded
 * first, holds the name. The compiler calls it once per module of a template, after the modules of the classes it
 * imports are evaluated, which have defined them, or left them out, by then.
 *
 * @param entries - The tag name of each component, or the selector of each directive after `@@`, with the class the
 *   template imports.
 */
export function _checkGlobals(entries: ReadonlyArray<readonly [selector: string, klass: object]>): void {
  if (!DEV_MODE) {
    return;
  }

  for (let i = 0; i < entries.length; i++) {
    const [selector, klass] = entries[i];
    const directive = selector.startsWith('@@');
    const global = directive ? _getDirective(selector.slice(2)) : customElements.get(selector);
    if (global && global !== klass) {
      const written = directive ? selector : `<${selector}>`;
      console.error(`${written} is ${global.name} globally, while the template imports ${(klass as { name: string }).name}: write it with the name of a scope holding ${(klass as { name: string }).name} (createScope), e.g. ${directive ? `@@legacy:${selector.slice(2)}` : `<legacy:${selector}>`}, or import the class defined globally`);
    }
  }
}

/**
 * Returns the scope created with a name, for the hydration of the elements the server created in it.
 *
 * @param name - The name of the scope.
 * @returns The scope, `undefined` when none is created with the name.
 */
export function _getScope(name: string): ElementScope | undefined {
  return scopes.get(name);
}

/**
 * Returns the scope the component rendering a context was created in, whose template renders in it the tags and the
 * selectors the scope holds.
 *
 * @param context - The context.
 * @returns The scope, `undefined` for a component created outside of the scopes, and while no scope exists.
 */
export function _componentScope(context: _Context): ElementScope | undefined {
  if (!scoped) {
    return undefined;
  }

  const registry = (context[COMPONENT] as Partial<Pick<Element, 'customElementRegistry'>> | null | undefined)?.customElementRegistry;
  return registry ? registryScopes.get(registry) : undefined;
}

/**
 * Returns the scope an element of a template is created in: the one its tag names (`<legacy:acme-button>`), else the
 * one of the component rendering it when the scope holds its tag name, else none, for the global registry.
 *
 * @param context - The context rendering the element.
 * @param tagName - The tag name of the element.
 * @param scope - The scope its tag names, if any.
 * @returns The scope, `undefined` for the global registry.
 */
export function _elementScope(context: _Context, tagName: string, scope: ElementScope | undefined): ElementScope | undefined {
  if (scope) {
    return scope;
  }

  const own = _componentScope(context);
  return own?.registry.get(tagName) ? own : undefined;
}

/**
 * Resolves how a query looking for the class of a component finds its elements in the page as it is now: once a scope
 * exists, the selector of the class is not enough to tell them.
 *
 * @param matcher - What the query looks for.
 * @returns The matcher to read the query with, the same one for any other target, and while no scope exists.
 */
export function _matchScoped(matcher: QueryMatcher): QueryMatcher {
  return matcher.component && matchComponent ? matchComponent(matcher, matcher.component) : matcher;
}

/**
 * Extends the selector of a component with the names the scopes give it, and keeps, among the elements found, the ones
 * of its class: a scope may give any of these names to another one.
 *
 * @param matcher - What the query looks for.
 * @param Component - The class of the component.
 * @returns The matcher. An element with the selector of the class not defined yet is found, as without scopes.
 */
function matchInScopes({ selector, description, pick }: QueryMatcher, Component: Constructor<HTMLElement>): QueryMatcher {
  const ofClass = (elements: Element[]) => elements.filter(element => element instanceof Component || element.localName === selector && !(INITIALIZE in element));
  return {
    selector: [selector, ...scopedNames.get(Component) ?? []].join(),
    description,
    pick: pick ? elements => pick(ofClass(elements)) : ofClass
  };
}

/**
 * Checks a component a scope defines.
 *
 * @param name - The name of the scope.
 * @param tagName - The tag name of the component in the scope.
 * @param Component - The class of the component.
 * @returns The class.
 * @throws When the class is not a component, or extends a native element.
 */
function checkElement(name: string, tagName: string, Component: Constructor<CustomElement>): Constructor<CustomElement> {
  // `instanceof CustomElement`, read without importing it: the modules of the templates import this one
  if (typeof Component !== 'function' || !(INITIALIZE in Component.prototype)) {
    throw new Error(`Element "${tagName}" of scope "${name}" is not a component: give the class decorated with @WebComponent`);
  }

  if (getWebComponentMetadata(Component)?.[INTERNAL_EXTENDS]) {
    throw new Error(`Element "${tagName}" of scope "${name}" is ${Component.name}, a customized built-in element: it is created with the tag of a native element, which no scope holds`);
  }

  return Component;
}

/**
 * Checks a directive a scope defines.
 *
 * @param name - The name of the scope.
 * @param selector - The selector of the directive in the scope.
 * @param Directive - The class of the directive.
 * @returns The class.
 * @throws When the class is neither a custom nor a structural directive.
 */
function checkDirective(name: string, selector: string, Directive: Constructor<CustomDirective | StructuralDirective>): Constructor<CustomDirective | StructuralDirective> {
  // `instanceof CustomDirective`, read without importing it, as for the components
  if (typeof Directive !== 'function' || !(DIRECTIVE_CONNECT in Directive.prototype || Directive.prototype instanceof StructuralDirective)) {
    throw new Error(`Directive "${selector}" of scope "${name}" is not a directive: give the class decorated with @Directive`);
  }

  return Directive;
}
