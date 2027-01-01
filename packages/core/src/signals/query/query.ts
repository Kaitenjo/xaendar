import { membersOf } from '@xaendar/internals/dom';
import { _toJson as toJson } from '@xaendar/reactivity';
import type { SignalOptions } from '@xaendar/signals';
import type { Constructor } from '@xaendar/types';
import { DIRECTIVE_CONNECT, IS_RENDERED, QUERIES } from '../../costants';
import type { CustomDirective } from '../../models/custom-directive/custom-directive';
import type { CustomElement } from '../../models/custom-element/custom-element';
import { _getAppliedDirectives } from '../../utils/applied-directives/applied-directives.util';
import { goesWithLeaving, withoutLeaving } from '../../utils/context/context.util';
import { _getElementRef, _queryElementRef } from '../../utils/element-refs/element-refs.util';
import { _matchScoped } from '../../utils/element-scope/element-scope.util';
import { getExtendedTagName, getSelector } from '../../utils/get-selector/get-selector.util';
import { reportError } from '../../utils/report-error/report-error.util';
import type { ElementQuery } from '../types/element-query.type';
import type { QueryDefinition } from '../types/query-definition.type';
import type { QueryMatcher } from '../types/query-matcher.type';
import type { QueryRead } from '../types/query-read.type';
import type { QueryScope } from '../types/query-scope.type';
import type { QuerySignal } from '../types/query-signal.type';
import type { QueryTarget } from '../types/query-target.type';

/**
 * Resolves how a query finds what it looks for: the elements its target matches, and what it holds for each of them.
 *
 * @param target - A CSS selector (a tag name, `.class`, `[attribute]`, a combination of them...), the class of a
 *   web component decorated with `@WebComponent`, or the class of a custom directive.
 * @param read - What the query holds for each element found: the element itself (`'element'`), or the instances of a
 *   custom directive applied to it. By default the element, or the instances of the directive the target is.
 * @returns The matcher: the elements matching the selector itself, the ones matching the selector a component is
 *   registered with (`button[is="copy-button"]` for a customized built-in element), or the ones a directive is applied
 *   to, mapped to what is read from them.
 * @throws When the target is a class neither decorated with `@WebComponent` nor extending `CustomDirective`.
 */
export function toMatcher(target: QueryTarget, read?: QueryRead): QueryMatcher {
  if (typeof target === 'string') {
    return withRead({ selector: target, description: describe(target, read) }, read);
  }

  if (isDirectiveClass(target)) {
    const description = describe(target.name, read);
    // By default the instances of the directive, otherwise the elements it is applied to, mapped to what is read
    return read === undefined
      ? { selector: '*', description, pick: elements => getDirectives(elements, target) }
      : withRead({ selector: '*', description, pick: elements => elements.filter(element => _getAppliedDirectives(element, target) !== undefined) }, read);
  }

  // A customized built-in element has the tag it extends, and its selector as `is`
  const extended = getExtendedTagName(target);
  const selector = extended ? `${extended}[is="${getSelector(target)}"]` : getSelector(target);
  return withRead({ selector, description: describe(selector, read), component: extended ? undefined : target }, read);
}

/**
 * Resolves how a query finds the elements an element ref names, and what it holds for each of them: the ref names
 * one element, or one in each row of a `@for`. The elements the ref names from now on are registered for it (see
 * `_queryElementRef`).
 *
 * @param name - The name of the ref, without the `#`.
 * @param read - What the query holds for each element: the element itself (`'element'`, the default), or the
 *   instances of a custom directive applied to it.
 * @returns The matcher of the elements named by the ref, mapped to what is read from them.
 */
export function toRefMatcher(name: string, read?: QueryRead): QueryMatcher {
  _queryElementRef(name);
  return withRead({
    selector: '*',
    description: describe(`#${name}`, read),
    pick: elements => elements.filter(element => _getElementRef(element) === name)
  }, read);
}

/**
 * Describes what a query looks for, as the error messages write it.
 *
 * @param target - What the target finds: a selector, the class of a directive or `#ref`.
 * @param read - What the query reads from the elements, if the options say it.
 * @returns The description, naming what is read too.
 */
function describe(target: string, read: QueryRead | undefined): string {
  if (read === undefined) {
    return target;
  }

  return `${target}, read: ${read === 'element' ? read : read.name}`;
}

/**
 * Makes a matcher of elements hold what is read from each of them.
 *
 * @param matcher - The matcher of the elements.
 * @param read - What is read: the instances of a directive applied to each element; `undefined` and `'element'` keep
 *   the elements.
 * @returns The matcher holding what is read.
 */
function withRead(matcher: QueryMatcher, read: QueryRead | undefined): QueryMatcher {
  if (read === undefined || read === 'element') {
    return matcher;
  }

  const { pick } = matcher;
  return { ...matcher, pick: elements => getDirectives(pick ? pick(elements) as Element[] : elements, read) };
}

/**
 * Tells whether the class a query looks for is a custom directive, rather than a web component.
 *
 * @param target - The class.
 * @returns `true` if the class extends `CustomDirective`.
 */
function isDirectiveClass(target: Exclude<QueryTarget, string>): target is Constructor<CustomDirective> {
  return DIRECTIVE_CONNECT in target.prototype;
}

/**
 * Collects the instances of a custom directive applied to some elements, as host directives or by a template.
 *
 * @param elements - The elements, in order.
 * @param Directive - The class of the directive.
 * @returns The instances, in the order of the elements.
 */
function getDirectives(elements: Element[], Directive: Constructor<CustomDirective>): CustomDirective[] {
  const retVal = new Array<CustomDirective>();
  for (let i = 0; i < elements.length; i++) {
    const directives = _getAppliedDirectives(elements[i], Directive);
    if (directives?.length) {
      retVal.push(...directives);
    }
  }

  return retVal;
}

/**
 * The prototype shared by the getters of the queries: it extends `Function.prototype`, so that the getter stays a
 * function, and holds their `get`, declared once instead of once per query.
 *
 * N.B. Deliberate, to save memory: `get` is an accessor giving the getter itself, which reads the query whatever it is
 * called on, so that `get` keeps working taken off its query (`const { get } = this.items`), as the function bound to
 * the signal each query held in a property of its own did. Do not make it a method reading `this`, nor a property of
 * each query.
 * Created by a function called at once for esbuild (see `INPUT_PROTOTYPE`).
 */
const QUERY_PROTOTYPE = /* @__PURE__ */ (() => Object.create(Function.prototype, {
  get: {
    /**
     * Gives the function reading the current result of the query: the query itself.
     *
     * @returns The query.
     */
    get(): unknown {
      return this;
    }
  },
  toJSON: { value: toJson }
}))();

/**
 * The options a node is observed with for the changes of its children and of their descendants.
 */
const SUBTREE_OPTIONS: MutationObserverInit = /* @__PURE__ */ Object.freeze({ childList: true, subtree: true });

/**
 * The options a node is observed with for the changes of its children alone.
 */
const CHILDREN_OPTIONS: MutationObserverInit = /* @__PURE__ */ Object.freeze({ childList: true, subtree: false });

/**
 * The options of the signal of a query holding every value found: it notifies only when the values change.
 */
const MANY_OPTIONS = /* @__PURE__ */ Object.freeze({ equals: sameElements });

/**
 * The Shadow DOM of the component of a query, where its template renders.
 */
export const ROOT_SCOPE: QueryScope = { observe: observeRoot, find: findInRoot, findFirst: findFirstInRoot };

/**
 * The children of the element of the component of a query, in the content passed to it.
 */
export const CHILDREN_SCOPE: QueryScope = { observe: observeChildren, find: findChildren };

/**
 * The children of the element of the component of a query and their descendants, in the content passed to it.
 */
export const DESCENDANTS_SCOPE: QueryScope = { observe: observeDescendants, find: findDescendants, findFirst: findFirstDescendant };

/**
 * The observer of the Shadow DOM of the components holding a query looking into it, created by the first of them.
 *
 * N.B. Deliberate, to save memory: one observer for every shadow root, and one for each way the content of an element
 * is observed (see {@link childrenObserver}, {@link descendantsObserver}), instead of an observer per query with the
 * function stopping it, which every query of every instance paid, in the browser too. A node cannot be taken out of an
 * observer alone, so it stays observed while its component is out of the DOM, when its queries are passed over (see
 * `ElementQuery.active`): an observer holds its nodes weakly, and keeps no component alive. Do not go back to an
 * observer per query.
 */
let rootObserver: MutationObserver | undefined;

/**
 * The observer of the children of the elements holding a query looking into them alone, created by the first of them.
 */
let childrenObserver: MutationObserver | undefined;

/**
 * The observer of the content of the elements holding a query looking into their children and their descendants,
 * created by the first of them.
 */
let descendantsObserver: MutationObserver | undefined;

/**
 * The elements what an observer tells changed, while their queries are read again: emptied once they are.
 */
const changed = new Set<Element>();

/**
 * The class of the queries, defined by the first query created (see {@link defineQueryClass}).
 */
let QueryClass: ReturnType<typeof defineQueryClass> | undefined;

/**
 * Tells whether two lists hold the same elements, or directives, in the same order.
 *
 * @param a - The first list.
 * @param b - The second list.
 * @returns `true` when the lists are equal.
 */
function sameElements(a: ReadonlyArray<unknown>, b: ReadonlyArray<unknown>): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

/**
 * Defines the class of the queries, a subclass of `Signal.State`, once: the query of an instance of a component is the
 * signal holding its value, with the component and what it looks for.
 *
 * The class is defined by the first query instead of at module level, since `Signal` is installed by `loadSignals()`:
 * the modules of `@xaendar/core` do not need it until they create a signal.
 *
 * N.B. Deliberate, to save memory: a query is one object, the signal itself, with its methods on the prototype, which
 * its element keeps to start it and stop it. It replaces, for every query of every instance, the functions reading the
 * value, starting and stopping the query, their context, and the lists of the element holding them. Do not go back to
 * closures, nor keep the data of a query in an object next to its signal.
 *
 * @returns The class.
 */
function defineQueryClass() {
  return class QueryNode<Value> extends Signal.State<Value> implements ElementQuery<Value> {
    /**
     * The component whose DOM is queried.
     */
    public readonly element: CustomElement;
    /**
     * What the query looks for, shared by every instance of the component.
     */
    public readonly definition: QueryDefinition;
    /**
     * Whether the query is started.
     */
    public active: boolean;

    /**
     * Creates the query, holding nothing: `null`, or an empty list when it holds every value found.
     *
     * @param element - The component.
     * @param definition - What the query looks for.
     */
    constructor(element: CustomElement, definition: QueryDefinition) {
      // The list is created per query: the one a component reads is its own, whatever it does with it
      super((definition.many ? [] : null) as Value, definition.many ? MANY_OPTIONS as unknown as SignalOptions<Value> : undefined);
      this.element = element;
      this.definition = definition;
      this.active = false;
    }

    /**
     * Starts the query: what it looks into is observed, and its value read.
     */
    public connect(): void {
      this.active = true;
      this.definition.scope.observe(this.element);
      this.update();
    }

    /**
     * Stops the query, which keeps its value: what it looks into stays observed, the query being passed over.
     */
    public disconnect(): void {
      this.active = false;
    }

    /**
     * Reads the value of the query again.
     */
    public update(): void {
      this.set(readQuery(this.element, this.definition) as Value);
    }
  };
}

/**
 * Creates a signal holding what a query finds in the DOM of an element, kept up to date while the element is
 * connected: it is read again each time the element is inserted into the DOM, right after the render, and each time
 * what the query looks into changes, until the element is removed from the DOM. Created on an element already rendered
 * (the decorators create it lazily, the first time the accessor is read), it starts at once instead of waiting for the
 * next connection.
 *
 * A query looking into the Shadow DOM follows every change of its tree; one looking into the content passed to the
 * element, its light DOM, follows the nodes added to it or removed from it, whether the Shadow DOM renders the content
 * or not, the `slot` attribute being an attribute like any other.
 *
 * N.B. Deliberate, to save memory: the getter keeps the query in its closure, and its `get` is the one of a prototype
 * shared by every query (see {@link QUERY_PROTOTYPE}), instead of a function bound to the signal kept in a property of
 * the getter. A query that has to find something is the same query with another getter, not a second signal wrapping
 * the first. Do not give the getter properties of its own.
 *
 * @template Value - The type of the queried value.
 * @param element - The component whose DOM is queried.
 * @param definition - What the query looks for, shared by every instance of the component.
 * @returns A {@link QuerySignal} instance.
 */
export function createQuerySignal<Value>(element: CustomElement, definition: QueryDefinition): QuerySignal<Value> {
  QueryClass ??= defineQueryClass();
  const query = new QueryClass<Value>(element, definition);
  addQuery(element, query);
  // Created lazily once the element has started the queries of this connection: it starts at once
  if (element[IS_RENDERED]()) {
    query.connect();
  }

  return asQuerySignal(definition.required ? () => requireValue(query) : () => query.get());
}

/**
 * Makes a function reading the result of a query the signal of the query: its `get` is the one every query shares.
 *
 * @template Value - The type of the queried value.
 * @param read - The function, created for the query.
 * @returns The function, as a {@link QuerySignal}.
 */
export function asQuerySignal<Value>(read: () => Value): QuerySignal<Value> {
  return Object.setPrototypeOf(read, QUERY_PROTOTYPE);
}

/**
 * Adds a query to the ones of its element.
 *
 * N.B. Deliberate, to save memory: the element keeps a lone query as it is, and an array of the exact length from the
 * second one, replaced when a query is added. Do not create the array for one query, nor `push` into it.
 *
 * @param element - The element.
 * @param query - The query.
 */
function addQuery(element: CustomElement, query: ElementQuery): void {
  const queries = element[QUERIES];
  if (!queries) {
    element[QUERIES] = query;
  } else {
    element[QUERIES] = Array.isArray(queries) ? queries.concat(query) : [queries, query];
  }
}

/**
 * Reads the value of a query that has to find something.
 *
 * @template Value - The type of the queried value.
 * @param query - The query.
 * @returns The value.
 * @throws When the query finds nothing, also before its element is connected for the first time.
 */
function requireValue<Value>(query: ElementQuery<Value>): Value {
  const value = query.get();
  if (value === null) {
    const { definition } = query;
    throw new Error(`${definition.required} '${definition.matcher.description}' of <${query.element.localName}>`);
  }

  return value;
}

/**
 * Observes the Shadow DOM of an element (see {@link ROOT_SCOPE}).
 *
 * @param element - The element.
 */
function observeRoot(element: CustomElement): void {
  (rootObserver ??= new MutationObserver(updateRootQueries)).observe(element.shadowRoot!, SUBTREE_OPTIONS);
}

/**
 * Observes the children of an element (see {@link CHILDREN_SCOPE}).
 *
 * @param element - The element.
 */
function observeChildren(element: CustomElement): void {
  (childrenObserver ??= new MutationObserver(updateChildrenQueries)).observe(element, CHILDREN_OPTIONS);
}

/**
 * Observes the children of an element and their descendants (see {@link DESCENDANTS_SCOPE}).
 *
 * @param element - The element.
 */
function observeDescendants(element: CustomElement): void {
  (descendantsObserver ??= new MutationObserver(updateDescendantsQueries)).observe(element, SUBTREE_OPTIONS);
}

/**
 * Reads again the queries looking into the shadow roots that changed: the callback of {@link rootObserver}.
 *
 * @param records - The changes.
 */
function updateRootQueries(records: MutationRecord[]): void {
  let last: Node | undefined;
  for (let i = 0; i < records.length; i++) {
    const { target } = records[i];
    // The changes of a node come one after the other, as the rows a `@for` adds to it
    if (target !== last) {
      last = target;
      // No host for a node removed from its shadow root meanwhile, whose removal is a change of its own. A host without
      // queries for a node moved meanwhile into another shadow root (`@@portal` moves an element before its children
      // render, and the browser still tells their changes to the observer of the root it left)
      const { host } = membersOf(target).getRootNode() as ShadowRoot;
      if (host && (host as CustomElement)[QUERIES]) {
        changed.add(host);
      }
    }
  }

  updateChanged(ROOT_SCOPE);
}

/**
 * Reads again the queries looking into the children of the elements whose children changed: the callback of
 * {@link childrenObserver}.
 *
 * @param records - The changes.
 */
function updateChildrenQueries(records: MutationRecord[]): void {
  for (let i = 0; i < records.length; i++) {
    changed.add(records[i].target as Element);
  }

  updateChanged(CHILDREN_SCOPE);
}

/**
 * Reads again the queries looking into the content of the elements whose content changed, at any depth: the callback
 * of {@link descendantsObserver}. A node changed is in the content of each of its ancestors, and of itself.
 *
 * @param records - The changes.
 */
function updateDescendantsQueries(records: MutationRecord[]): void {
  let last: Node | undefined;
  for (let i = 0; i < records.length; i++) {
    const { target } = records[i];
    if (target !== last) {
      last = target;
      for (let node: Node | null = target; node; node = membersOf(node).parentNode) {
        if ((node as CustomElement)[QUERIES]) {
          changed.add(node as Element);
        }
      }
    }
  }

  updateChanged(DESCENDANTS_SCOPE);
}

/**
 * Reads again the queries of the elements that changed looking where the change is, in the order the elements changed
 * and the queries were created, then forgets the elements.
 *
 * @param scope - Where the queries look.
 */
function updateChanged(scope: QueryScope): void {
  for (const element of changed) {
    // Only an element holding a query is observed, and told changed
    const queries = (element as CustomElement)[QUERIES] as ElementQuery | ElementQuery[];
    if (Array.isArray(queries)) {
      for (let i = 0; i < queries.length; i++) {
        updateQuery(queries[i], scope);
      }
    } else {
      updateQuery(queries, scope);
    }
  }

  changed.clear();
}

/**
 * Reads a query again when it is started and looks where a change is. Its error is reported without stopping the
 * queries after it, as when each query had an observer of its own.
 *
 * @param query - The query.
 * @param scope - Where the change is.
 */
function updateQuery(query: ElementQuery, scope: QueryScope): void {
  if (query.active && query.definition.scope === scope) {
    try {
      query.update();
    } catch (error) {
      reportError(error);
    }
  }
}

/**
 * Reads what a query finds in the DOM of its element: every value its matcher finds where the query looks, in
 * document order, or the first one, `null` when there is none. The elements leaving the DOM are no longer part of the
 * template (see `onLeave`): they are passed over.
 *
 * @param element - The component whose DOM is queried.
 * @param definition - What the query looks for.
 * @returns The value of the query.
 */
function readQuery(element: CustomElement, { matcher, many, scope }: QueryDefinition): unknown {
  const { selector, pick } = _matchScoped(matcher);
  // Only a query holding the elements themselves can stop at the first one
  if (!many && !pick && scope.findFirst) {
    const found = scope.findFirst(element, selector);
    if (!found || !goesWithLeaving(found)) {
      return found;
    }
  }

  const elements = withoutLeaving(scope.find(element, selector));
  const values = pick ? pick(elements) : elements;
  return many ? values : values[0] ?? null;
}

/**
 * Finds the elements of the Shadow DOM of an element matching a selector, in document order.
 *
 * @param element - The element.
 * @param selector - The selector.
 * @returns The elements.
 */
function findInRoot(element: CustomElement, selector: string): Element[] {
  return Array.from(element.shadowRoot!.querySelectorAll(selector));
}

/**
 * Finds the first element of the Shadow DOM of an element matching a selector.
 *
 * @param element - The element.
 * @param selector - The selector.
 * @returns The first one, `null` when there is none.
 */
function findFirstInRoot(element: CustomElement, selector: string): Element | null {
  return element.shadowRoot!.querySelector(selector);
}

/**
 * Finds the children of an element matching a selector, in document order.
 *
 * @param element - The element.
 * @param selector - The selector.
 * @returns The children.
 */
function findChildren(element: CustomElement, selector: string): Element[] {
  return Array.from(membersOf(element).children).filter(child => membersOf(child).matches(selector));
}

/**
 * Finds the elements at any depth of the light DOM of an element matching a selector, in document order.
 *
 * @param element - The element.
 * @param selector - The selector.
 * @returns The elements.
 */
function findDescendants(element: CustomElement, selector: string): Element[] {
  return Array.from(membersOf(element).querySelectorAll(selector));
}

/**
 * Finds the first element at any depth of the light DOM of an element matching a selector.
 *
 * @param element - The element.
 * @param selector - The selector.
 * @returns The first one, `null` when there is none.
 */
function findFirstDescendant(element: CustomElement, selector: string): Element | null {
  return membersOf(element).querySelector(selector);
}
