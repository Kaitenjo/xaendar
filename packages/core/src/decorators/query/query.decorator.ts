import type { AccessorDecorator } from '@xaendar/types';
import type { CustomElement } from '../../models/custom-element/custom-element';
import { createContentQuerySignal, createQuerySignal, toMatcher, toRefMatcher } from '../../signals/query/query';
import type { QueryContentOptions } from '../../signals/types/query-content-options.type';
import type { QueryElement } from '../../signals/types/query-element.type';
import type { QueryMatcher } from '../../signals/types/query-matcher.type';
import type { QueryOptions } from '../../signals/types/query-options.type';
import type { QuerySignal } from '../../signals/types/query-signal.type';
import type { QueryTarget } from '../../signals/types/query-target.type';
import type { RefQueryDecorator } from '../../types/query/ref-query-decorator.type';
import type { SingleQueryDecorator } from '../../types/query/single-query-decorator.type';
import type { ContentTemplate } from '../../types/content-template.type';
import type { TemplateRef } from '../../types/template-ref.type';
import { getContentTemplate, getContentTemplates, NO_CONTENT_TEMPLATES } from '../../utils/content-templates/content-templates.util';
import { goesWithLeaving, withoutLeaving } from '../../utils/context/context.util';

/**
 * Decorator that binds an accessor of a web component to the first element
 * of its Shadow DOM that matches the given CSS selector, or that is an instance of the given web component.
 *
 * Transforms the decorated accessor into a read-only {@link QuerySignal}
 * holding the matching element, or `null` if there is none. The signal is
 * updated each time the Shadow DOM changes.
 *
 * The target is a CSS selector (a tag name, `.class`, `[attribute]`...), the class of a web component decorated with
 * `@WebComponent`, whose selector is matched, or the class of a custom directive, whose instance applied to an element
 * is held instead. The `read` option tells what is held for the element found: the element itself (`'element'`), also
 * when the target is a directive, or the instance of a directive applied to it, by its class.
 *
 * @example
 * ```ts
 * \@Query('[preview]')
 * accessor preview: QuerySignal<HTMLElement | null>;
 *
 * \@Query(MyButtonComponent)
 * accessor button: QuerySignal<MyButtonComponent | null>;
 *
 * \@Query(TooltipDirective)
 * accessor tooltip: QuerySignal<TooltipDirective | null>;
 *
 * \@Query('.help', { read: TooltipDirective })
 * accessor helpTooltip: QuerySignal<TooltipDirective | null>;
 *
 * \@Query<HTMLButtonElement>(TooltipDirective, { read: 'element' })
 * accessor withTooltip: QuerySignal<HTMLButtonElement | null>;
 * ```
 */
export const Query = Object.assign(singleQuery(query) as unknown as SingleQueryDecorator<null, object>, {
  /**
   * Decorator that binds an accessor of a web component to the first element
   * of its Shadow DOM that matches the given CSS selector, or that is an instance of the given web component,
   * when there must be one. It takes the targets and the options of `@Query`.
   *
   * Transforms the decorated accessor into a read-only {@link QuerySignal}
   * holding the matching element. The signal is updated each time the Shadow DOM changes,
   * and reading it throws when no element matches, also before the element is connected for the first time.
   *
   * @example
   * ```ts
   * \@Query.required('[preview]')
   * accessor preview: QuerySignal<HTMLElement>;
   * ```
   */
  required: singleQuery(queryRequired) as unknown as SingleQueryDecorator<never, object>,
  /**
   * Decorator that binds an accessor of a web component to all the elements
   * of its Shadow DOM that match the given CSS selector, or that are instances of the given web component.
   *
   * Transforms the decorated accessor into a read-only {@link QuerySignal}
   * holding the array of the matching elements, in document order (empty if there
   * are none). The signal is updated each time the Shadow DOM changes.
   *
   * @param target - A CSS selector (a tag name, `.class`, `[attribute]`...), or the class of a
   *   web component decorated with `@WebComponent`, whose selector is matched, or the class of a custom directive, whose
   *   instances applied to the elements are held instead.
   * @returns An accessor decorator that replaces the field with a `QuerySignal`.
   *
   * @example
   * ```ts
   * \@Query.all('[item]')
   * accessor items: QuerySignal<HTMLElement[]>;
   *
   * \@Query.all(MyButtonComponent)
   * accessor buttons: QuerySignal<MyButtonComponent[]>;
   * ```
   */
  all: function all<ElementType extends HTMLElement = HTMLElement, Target extends QueryTarget = string, Class extends CustomElement = CustomElement>(target: Target): AccessorDecorator<Class, QuerySignal<QueryElement<Target, ElementType>[]>> {
    return lazyQuery<QueryElement<Target, ElementType>[], Class>(element => queryAll(element, target));
  },
  /**
   * Decorator that binds an accessor of a web component to the first element of its Shadow DOM named by an element ref
   * (`#name`) of its template, or, with the `read` option, to the instance of a directive applied to it.
   *
   * Transforms the decorated accessor into a read-only {@link QuerySignal}
   * holding the element, or `null` if there is none. The signal is
   * updated each time the Shadow DOM changes.
   *
   * @example
   * ```ts
   * \@Query.ref('field')
   * accessor field: QuerySignal<HTMLInputElement | null>;
   *
   * \@Query.ref('field', { read: TooltipDirective })
   * accessor fieldTooltip: QuerySignal<TooltipDirective | null>;
   * ```
   */
  ref: refQuery(queryRef) as unknown as RefQueryDecorator<null>,
  /**
   * Decorator that binds an accessor of a web component to the first element of its Shadow DOM named by an element
   * ref (`#name`) of its template, when there must be one. It takes the options of `@Query.ref`.
   *
   * Transforms the decorated accessor into a read-only {@link QuerySignal}
   * holding the element. The signal is updated each time the Shadow DOM changes,
   * and reading it throws when no element is named by the ref, also before the element is connected for the first time.
   *
   * @example
   * ```ts
   * @Query.refRequired('field')
   * accessor field: QuerySignal<HTMLInputElement>;
   * ```
   */
  refRequired: refQuery(queryRefRequired) as unknown as RefQueryDecorator<never>,
  /**
   * Decorator that binds an accessor of a web component to all the elements of its Shadow DOM named by an element ref
   * (`#name`) of its template: one for each row of the `@for` declaring it.
   *
   * Transforms the decorated accessor into a read-only {@link QuerySignal}
   * holding the array of the elements, in document order (empty if there
   * are none). The signal is updated each time the Shadow DOM changes.
   *
   * @param name - The name of the ref, without the `#`.
   * @returns An accessor decorator that replaces the field with a `QuerySignal`.
   *
   * @example
   * ```ts
   * @Query.refAll('note')
   * accessor notes: QuerySignal<HTMLInputElement[]>;
   * ```
   */
  refAll: function refAll<ElementType extends Element = HTMLElement, Class extends CustomElement = CustomElement>(name: string): AccessorDecorator<Class, QuerySignal<ElementType[]>> {
    return lazyQuery<ElementType[], Class>(element => queryRefAll<ElementType>(element, name));
  },
  /**
   * Decorator that binds an accessor of a web component to the first element of the content passed to it, its light
   * DOM, that matches the given CSS selector or is an instance of the given web component, as `contentChild` of
   * Angular: the content counts whether the Shadow DOM renders it or not, and the `slot` attribute is an attribute like
   * any other. The children of the component and their descendants are queried, only the children with
   * `descendants: false`. It takes the targets of `@Query`, and the `read` option among the options of the content.
   *
   * Transforms the decorated accessor into a read-only {@link QuerySignal}
   * holding the matching element, or `null` if there is none. The signal is
   * updated each time a node is added to the content or removed from it.
   *
   * @example
   * ```ts
   * @Query.content('[header]')
   * accessor header: QuerySignal<HTMLElement | null>;
   *
   * @Query.content('[slot="footer"]')
   * accessor footer: QuerySignal<HTMLElement | null>;
   *
   * @Query.content(MyButtonComponent, { descendants: false })
   * accessor button: QuerySignal<MyButtonComponent | null>;
   * ```
   */
  content: singleQuery(queryContent) as unknown as SingleQueryDecorator<null, QueryContentOptions>,
  /**
   * Decorator that binds an accessor of a web component to the first element of the content passed to it, its light
   * DOM, that matches the given CSS selector or is an instance of the given web component, when there must be one.
   * It takes the targets and the options of `@Query.content`.
   *
   * Transforms the decorated accessor into a read-only {@link QuerySignal}
   * holding the matching element. The signal is updated each time a node is added to the content or removed from it,
   * and reading it throws when no element matches, also before the element is connected for the first time.
   *
   * @example
   * ```ts
   * @Query.contentRequired('[header]')
   * accessor header: QuerySignal<HTMLElement>;
   * ```
   */
  contentRequired: singleQuery(queryContentRequired) as unknown as SingleQueryDecorator<never, QueryContentOptions>,
  /**
   * Decorator that binds an accessor of a web component to all the elements of the content passed to it, its light
   * DOM, that match the given CSS selector or are instances of the given web component, in document order, as
   * `contentChildren` of Angular: the content counts whether the Shadow DOM renders it or not, and the `slot`
   * attribute is an attribute like any other. Only the children of the component are queried, their descendants too
   * with `descendants: true`.
   *
   * Transforms the decorated accessor into a read-only {@link QuerySignal}
   * holding the array of the matching elements (empty if there are none). The signal is
   * updated each time a node is added to the content or removed from it.
   *
   * @param target - A CSS selector (a tag name, `.class`, `[attribute]`...), or the class of a
   *   web component decorated with `@WebComponent`, whose selector is matched, or the class of a custom directive, whose
   *   instances applied to the elements are held instead.
   * @param options - Extends the query to the descendants of the children.
   * @returns An accessor decorator that replaces the field with a `QuerySignal`.
   *
   * @example
   * ```ts
   * @Query.contentAll('[item]')
   * accessor items: QuerySignal<HTMLElement[]>;
   *
   * @Query.contentAll(MyButtonComponent, { descendants: true })
   * accessor buttons: QuerySignal<MyButtonComponent[]>;
   * ```
   */
  contentAll: function contentAll<ElementType extends HTMLElement = HTMLElement, Target extends QueryTarget = string, Class extends CustomElement = CustomElement>(target: Target, options?: QueryContentOptions): AccessorDecorator<Class, QuerySignal<QueryElement<Target, ElementType>[]>> {
    return lazyQuery<QueryElement<Target, ElementType>[], Class>(element => queryContentAll(element, target, options));
  },
  /**
   * Decorator that binds an accessor of a web component to the template passed to it as content under a name, a
   * `<template name(…)>` written among the children of its element, as `contentChild` of Angular reading a
   * `TemplateRef`: the component renders it with `@render`, passing the arguments of its parameters, while its content
   * reads the variables and the members of the template declaring it, as `ngTemplateOutlet` does with its context.
   *
   * Transforms the decorated accessor into a read-only {@link QuerySignal} holding the template, or `null` if none is
   * passed under the name. The templates are passed before the component is connected, and never change: the signal
   * holds the template from the first render, the one of the server and the hydration included.
   *
   * @param name - The name of the template, the one it is declared with.
   * @returns An accessor decorator that replaces the field with a `QuerySignal`.
   *
   * @example
   * ```ts
   * // <my-list items="{users()}"><template row(user: User)>{ user.name }</template></my-list>
   * \@Query.contentTemplate<[user: User]>('row')
   * accessor row!: QuerySignal<TemplateRef<[user: User]> | null>;
   * // In the template of my-list: @for (item of items(); track item.id) { @render row()(item) }
   * ```
   */
  contentTemplate: function contentTemplate<Params extends unknown[] = [], Class extends CustomElement = CustomElement>(name: string): AccessorDecorator<Class, QuerySignal<TemplateRef<Params> | null>> {
    return lazyQuery<TemplateRef<Params> | null, Class>(element => queryContentTemplate<Params>(element, name));
  },
  /**
   * Decorator that binds an accessor of a web component to the template passed to it as content under a name, when
   * there must be one. It takes the name of `@Query.contentTemplate`.
   *
   * Transforms the decorated accessor into a read-only {@link QuerySignal} holding the template, whose reading throws
   * when none is passed under the name.
   *
   * @param name - The name of the template, the one it is declared with.
   * @returns An accessor decorator that replaces the field with a `QuerySignal`.
   *
   * @example
   * ```ts
   * \@Query.contentTemplateRequired<[user: User]>('row')
   * accessor row!: QuerySignal<TemplateRef<[user: User]>>;
   * ```
   */
  contentTemplateRequired: function contentTemplateRequired<Params extends unknown[] = [], Class extends CustomElement = CustomElement>(name: string): AccessorDecorator<Class, QuerySignal<TemplateRef<Params>>> {
    return lazyQuery<TemplateRef<Params>, Class>(element => queryContentTemplateRequired<Params>(element, name));
  },
  /**
   * Decorator that binds an accessor of a web component to all the templates passed to it as content under a name, in
   * the order they are written, each one with the static attributes of its `<template>`: the columns of a table, the
   * steps of a wizard, written by the parent as `<template column(order: Order) header="Total">…</template>`.
   *
   * Transforms the decorated accessor into a read-only {@link QuerySignal} holding a frozen array of
   * {@link ContentTemplate}, empty when none is passed under the name. The templates are passed before the component is
   * connected, and never change: the array is computed once, at the first read once they are passed.
   *
   * @param name - The name of the templates, the one they are declared with.
   * @returns An accessor decorator that replaces the field with a `QuerySignal`.
   *
   * @example
   * ```ts
   * // <ex-table rows="{orders()}"><template column(order) header="Total">{ order.total }</template></ex-table>
   * \@Query.contentTemplateAll<[row: Row]>('column')
   * accessor columns!: QuerySignal<readonly ContentTemplate<[row: Row]>[]>;
   * // In the template of ex-table: @for (column of columns(); track $index) { <th>{ column.attributes.header }</th> }
   * ```
   */
  contentTemplateAll: function contentTemplateAll<Params extends unknown[] = [], Class extends CustomElement = CustomElement>(name: string): AccessorDecorator<Class, QuerySignal<readonly ContentTemplate<Params>[]>> {
    return lazyQuery<readonly ContentTemplate<Params>[], Class>(element => queryContentTemplateAll<Params>(element, name));
  }
});

/**
 * Creates a signal holding the template passed as content to `element` under a name, or `null` if there is none (see
 * `_setContentTemplates`). The templates never change once passed: the signal reads them, it does not observe anything.
 *
 * @template Params - The parameters of the template.
 * @param element - The component the template is passed to.
 * @param name - The name of the template.
 * @returns A {@link QuerySignal} of the template.
 */
export function queryContentTemplate<Params extends unknown[]>(element: CustomElement, name: string): QuerySignal<TemplateRef<Params> | null> {
  const get = () => (getContentTemplate(element, name) ?? null) as TemplateRef<Params> | null;
  return Object.assign(function () { return get(); }, { get });
}

/**
 * Creates a signal holding the template passed as content to `element` under a name, whose reading throws when there is
 * none.
 *
 * @template Params - The parameters of the template.
 * @param element - The component the template is passed to.
 * @param name - The name of the template.
 * @returns A {@link QuerySignal} of the template.
 */
export function queryContentTemplateRequired<Params extends unknown[]>(element: CustomElement, name: string): QuerySignal<TemplateRef<Params>> {
  return requireMatch(queryContentTemplate<Params>(element, name), `No template named '${name}' is passed as content to <${element.localName}>, as its required content template query needs`);
}

/**
 * Creates a signal holding all the templates passed as content to `element` under a name (see
 * `_setContentTemplates`): computed at the first read once the templates are passed, since they never change, an empty
 * array before.
 *
 * @template Params - The parameters of the templates.
 * @param element - The component the templates are passed to.
 * @param name - The name of the templates.
 * @returns A {@link QuerySignal} of the templates.
 */
export function queryContentTemplateAll<Params extends unknown[]>(element: CustomElement, name: string): QuerySignal<readonly ContentTemplate<Params>[]> {
  let templates: readonly ContentTemplate<Params>[] | undefined;
  const get = () => (templates ??= getContentTemplates<Params>(element, name)) ?? NO_CONTENT_TEMPLATES;
  return Object.assign(function () { return get(); }, { get });
}

/**
 * Creates the decorator of an accessor holding a query signal, given the function creating the signal on a component.
 *
 * The signal of an instance is created lazily, the first time the accessor is read, and kept in the storage of the
 * accessor: a query never read allocates no signal, no hooks and no observer. Created once the component is rendered, it
 * starts at once (see `createQuerySignal`).
 *
 * N.B. The signal is kept in the private storage the `accessor` already has for each instance. Do not keep it in a
 * variable of the decorator, which runs once per class: every instance would share one signal, querying one element.
 *
 * @template Value - What the query holds.
 * @template Class - The component declaring the accessor.
 * @param create - Creates the signal of the query on the component.
 * @returns The accessor decorator.
 */
function lazyQuery<Value, Class extends CustomElement = CustomElement>(create: (element: Class) => QuerySignal<Value>): AccessorDecorator<Class, QuerySignal<Value>> {
  return target => ({
    get(): QuerySignal<Value> {
      let signal = target.get.call(this);
      if (!signal) {
        signal = create(this);
        target.set.call(this, signal);
      }

      return signal;
    }
  });
}

/**
 * Creates a decorator of a query holding a single element, given the function creating its signal: its typed
 * signatures are described by {@link SingleQueryDecorator}.
 *
 * @template Options - The options of the query.
 * @param create - Creates the signal of the query on the component, from its target and its options.
 * @returns The decorator, taking the target and the options.
 */
function singleQuery<Options>(create: (element: CustomElement, target: QueryTarget, options?: Options) => QuerySignal<unknown>): (target: QueryTarget, options?: Options) => AccessorDecorator<CustomElement, QuerySignal<unknown>> {
  return (target, options) => lazyQuery(element => create(element, target, options));
}

/**
 * Creates a decorator of a query holding the element an element ref names, given the function creating its signal:
 * its typed signatures are described by {@link RefQueryDecorator}.
 *
 * @param create - Creates the signal of the query on the component, from the name of the ref and the options.
 * @returns The decorator, taking the name of the ref and the options.
 */
function refQuery(create: (element: CustomElement, name: string, options?: QueryOptions) => QuerySignal<unknown>): (name: string, options?: QueryOptions) => AccessorDecorator<CustomElement, QuerySignal<unknown>> {
  return (name, options) => lazyQuery(element => create(element, name, options));
}

/**
 * Creates a signal holding the first element of the Shadow DOM of `element`
 * matching the target, or `null` if there is none.
 *
 * @template Value - What the query holds: the element, or the instance of a directive.
 * @param element - The component whose Shadow DOM is queried.
 * @param target - A CSS selector, the class of a web component or the class of a custom directive.
 * @param options - What the query reads from the element.
 * @returns A {@link QuerySignal} of the matching element, or of the instance of the directive.
 * @throws When the target is a class neither decorated with `@WebComponent` nor extending `CustomDirective`.
 */
export function query<Value>(element: CustomElement, target: QueryTarget, options?: QueryOptions): QuerySignal<Value | null> {
  return queryFirst(element, toMatcher(target, options?.read));
}

/**
 * Creates a signal holding the first element of the Shadow DOM of `element` matching the target,
 * whose reading throws when there is none.
 *
 * @template Value - What the query holds: the element, or the instance of a directive.
 * @param element - The component whose Shadow DOM is queried.
 * @param target - A CSS selector, the class of a web component or the class of a custom directive.
 * @param options - What the query reads from the element.
 * @returns A {@link QuerySignal} of the matching element, or of the instance of the directive.
 * @throws When the target is a class neither decorated with `@WebComponent` nor extending `CustomDirective`.
 */
export function queryRequired<Value>(element: CustomElement, target: QueryTarget, options?: QueryOptions): QuerySignal<Value> {
  const matcher = toMatcher(target, options?.read);
  return requireMatch(queryFirst<Value>(element, matcher), `No element matches the required query '${matcher.description}' of <${element.localName}>`);
}

/**
 * Creates a signal holding all the elements of the Shadow DOM of `element`
 * matching the target, in document order.
 * The signal notifies only when the set of matching elements changes.
 *
 * @template Target - The {@link QueryTarget} of the query.
 * @param element - The component whose Shadow DOM is queried.
 * @param target - A CSS selector, the class of a web component or the class of a custom directive.
 * @returns A {@link QuerySignal} of the matching elements, or of the instances of the directive.
 * @throws When the target is a class neither decorated with `@WebComponent` nor extending `CustomDirective`.
 */
export function queryAll<Target extends QueryTarget, ElementType extends HTMLElement>(element: CustomElement, target: Target): QuerySignal<QueryElement<Target, ElementType>[]> {
  return queryEvery(element, toMatcher(target));
}

/**
 * Creates a signal holding the first element of the Shadow DOM of `element` named by an element ref, or `null` if
 * there is none.
 *
 * @template Value - What the query holds: the element, or the instance of a directive.
 * @param element - The component whose Shadow DOM is queried.
 * @param name - The name of the ref, without the `#`.
 * @param options - What the query reads from the element.
 * @returns A {@link QuerySignal} of the element, or of the instance of the directive.
 */
export function queryRef<Value>(element: CustomElement, name: string, options?: QueryOptions): QuerySignal<Value | null> {
  return queryFirst(element, toRefMatcher(name, options?.read));
}

/**
 * Creates a signal holding the first element of the Shadow DOM of `element` named by an element ref, whose reading
 * throws when there is none.
 *
 * @template Value - What the query holds: the element, or the instance of a directive.
 * @param element - The component whose Shadow DOM is queried.
 * @param name - The name of the ref, without the `#`.
 * @param options - What the query reads from the element.
 * @returns A {@link QuerySignal} of the element, or of the instance of the directive.
 */
export function queryRefRequired<Value>(element: CustomElement, name: string, options?: QueryOptions): QuerySignal<Value> {
  const matcher = toRefMatcher(name, options?.read);
  return requireMatch(queryFirst<Value>(element, matcher), `No element is named by the required ref '${matcher.description}' of <${element.localName}>`);
}

/**
 * Creates a signal holding all the elements of the Shadow DOM of `element` named by an element ref, one for each row
 * of the `@for` declaring it, in document order. The signal notifies only when the set of elements changes.
 *
 * @template ElementType - The type of the elements.
 * @param element - The component whose Shadow DOM is queried.
 * @param name - The name of the ref, without the `#`.
 * @returns A {@link QuerySignal} of the elements.
 */
export function queryRefAll<ElementType extends Element>(element: CustomElement, name: string): QuerySignal<ElementType[]> {
  return queryEvery(element, toRefMatcher(name));
}

/**
 * Creates a signal holding the first element of the content passed to `element`, its light DOM, matching the target,
 * or `null` if there is none. The children of `element` and their descendants are queried, by default.
 *
 * @template Value - What the query holds: the element, or the instance of a directive.
 * @param element - The component whose content is queried.
 * @param target - A CSS selector, the class of a web component or the class of a custom directive.
 * @param options - Restricts the query to the children of `element`, and tells what it reads from the element.
 * @returns A {@link QuerySignal} of the matching element, or of the instance of the directive.
 * @throws When the target is a class neither decorated with `@WebComponent` nor extending `CustomDirective`.
 */
export function queryContent<Value>(element: CustomElement, target: QueryTarget, options: QueryContentOptions & QueryOptions = {}): QuerySignal<Value | null> {
  return createContentQuerySignal<Value, Value | null>(element, toMatcher(target, options.read), options.descendants ?? true, items => items[0] ?? null, null);
}

/**
 * Creates a signal holding the first element of the content passed to `element`, its light DOM, matching the target,
 * whose reading throws when there is none. The children of `element` and their descendants are queried, by default.
 *
 * @template Value - What the query holds: the element, or the instance of a directive.
 * @param element - The component whose content is queried.
 * @param target - A CSS selector, the class of a web component or the class of a custom directive.
 * @param options - Restricts the query to the children of `element`, and tells what it reads from the element.
 * @returns A {@link QuerySignal} of the matching element, or of the instance of the directive.
 * @throws When the target is a class neither decorated with `@WebComponent` nor extending `CustomDirective`.
 */
export function queryContentRequired<Value>(element: CustomElement, target: QueryTarget, options?: QueryContentOptions & QueryOptions): QuerySignal<Value> {
  return requireMatch(queryContent<Value>(element, target, options), `No element matches the required content query '${toMatcher(target, options?.read).description}' of <${element.localName}>`);
}

/**
 * Creates a signal holding all the elements of the content passed to `element`, its light DOM, matching the target,
 * in document order. Only the children of `element` are queried, by default.
 * The signal notifies only when the set of matching elements changes.
 *
 * @template Target - The {@link QueryTarget} of the query.
 * @param element - The component whose content is queried.
 * @param target - A CSS selector, the class of a web component or the class of a custom directive.
 * @param options - Extends the query to the descendants of the children of `element`.
 * @returns A {@link QuerySignal} of the matching elements, or of the instances of the directive.
 * @throws When the target is a class neither decorated with `@WebComponent` nor extending `CustomDirective`.
 */
export function queryContentAll<Target extends QueryTarget, ElementType extends HTMLElement>(element: CustomElement, target: Target, options: QueryContentOptions = {}): QuerySignal<QueryElement<Target, ElementType>[]> {
  return createContentQuerySignal<QueryElement<Target, ElementType>, QueryElement<Target, ElementType>[]>(element, toMatcher(target), options.descendants ?? false, items => items, [], sameElements);
}

/**
 * Creates a signal holding the first value a matcher finds in the Shadow DOM of `element`, or `null` if there is none.
 *
 * @template Value - The type of the value.
 * @param element - The component whose Shadow DOM is queried.
 * @param matcher - How the query finds what it looks for.
 * @returns A {@link QuerySignal} of the value.
 */
function queryFirst<Value>(element: CustomElement, { selector, pick }: QueryMatcher): QuerySignal<Value | null> {
  const read = pick
    ? (shadowRoot: ShadowRoot) => (pick(withoutLeaving(Array.from(shadowRoot.querySelectorAll(selector))))[0] ?? null) as Value | null
    : (shadowRoot: ShadowRoot) => readFirst(shadowRoot, selector) as Value | null;
  return createQuerySignal<Value | null>(element, read, null);
}

/**
 * Reads the first element of a Shadow DOM matching a selector, passing over the elements leaving the DOM (see
 * `onLeave`), which are no longer part of the template.
 *
 * @param shadowRoot - The Shadow DOM.
 * @param selector - The selector.
 * @returns The element, `null` when there is none.
 */
function readFirst(shadowRoot: ShadowRoot, selector: string): Element | null {
  const found = shadowRoot.querySelector(selector);
  return found && goesWithLeaving(found) ? withoutLeaving(Array.from(shadowRoot.querySelectorAll(selector)))[0] ?? null : found;
}

/**
 * Creates a signal holding all the values a matcher finds in the Shadow DOM of `element`, in document order.
 * The signal notifies only when the set of values changes.
 *
 * @template Value - The type of the values.
 * @param element - The component whose Shadow DOM is queried.
 * @param matcher - How the query finds what it looks for.
 * @returns A {@link QuerySignal} of the values.
 */
function queryEvery<Value>(element: CustomElement, matcher: QueryMatcher): QuerySignal<Value[]> {
  return createQuerySignal<Value[]>(element, shadowRoot => readEvery<Value>(shadowRoot, matcher), [], sameElements);
}

/**
 * Reads all the values a matcher finds in a Shadow DOM, in document order.
 *
 * @template Value - The type of the values.
 * @param shadowRoot - The Shadow DOM.
 * @param matcher - How the query finds what it looks for.
 * @returns The values.
 */
function readEvery<Value>(shadowRoot: ShadowRoot, { selector, pick }: QueryMatcher): Value[] {
  // The elements leaving the DOM are no longer part of the template (see `onLeave`)
  const elements = withoutLeaving(Array.from(shadowRoot.querySelectorAll(selector)));
  return (pick ? pick(elements) : elements) as Value[];
}

/**
 * Wraps the signal of a query looking for one element so that reading it throws when there is none.
 *
 * @template Value - The type of the matching element.
 * @param signal - The signal of the query, holding `null` when no element matches.
 * @param message - The message of the error thrown when no element matches.
 * @returns A {@link QuerySignal} of the matching element.
 */
function requireMatch<Value>(signal: QuerySignal<Value | null>, message: string): QuerySignal<Value> {
  const get = () => {
    const value = signal.get();
    if (value === null) {
      throw new Error(message);
    }

    return value;
  };

  return Object.assign(function () { return get(); }, { get });
}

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
