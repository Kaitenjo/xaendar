import type { AccessorDecorator } from '@xaendar/types';
import { INTERNAL_QUERIES } from '../../costants';
import type { CustomElement } from '../../models/custom-element/custom-element';
import { asQuerySignal, CHILDREN_SCOPE, createQuerySignal, DESCENDANTS_SCOPE, ROOT_SCOPE, toMatcher, toRefMatcher } from '../../signals/query/query';
import type { QueryContentOptions } from '../../signals/types/query-content-options.type';
import type { QueryDefinition } from '../../signals/types/query-definition.type';
import type { QueryElement } from '../../signals/types/query-element.type';
import type { QueryOptions } from '../../signals/types/query-options.type';
import type { QuerySignal } from '../../signals/types/query-signal.type';
import type { QueryTarget } from '../../signals/types/query-target.type';
import type { ContentTemplate } from '../../types/content-template.type';
import type { RefQueryDecorator } from '../../types/query/ref-query-decorator.type';
import type { SingleQueryDecorator } from '../../types/query/single-query-decorator.type';
import type { TemplateRef } from '../../types/template-ref.type';
import type { WebComponentMetadata } from '../../types/web-component/web-component-metadata.type';
import { getContentTemplate, getContentTemplates, NO_CONTENT_TEMPLATES } from '../../utils/content-templates/content-templates.util';
import { _queryElementRef } from '../../utils/element-refs/element-refs.util';
import { DEV_MODE } from '../../utils/dev-mode/dev-mode.util';

/**
 * `@Query` alone, without the forms {@link Query} holds: compiling the decorators, the CLI writes the export of the
 * form a component uses in place of it (`_QueryRequired` for `Query.required`), since a bundler drops no member of an
 * object. `Query` holds them all for the code compiled otherwise.
 *
 * N.B. The export of a form is named `_Query` followed by its name, the first letter uppercase: a form added to `Query`
 * needs it, and its name in the list of the CLI (`QUERY_FORMS` of `utils/decorator-forms`), or its applications bundle
 * every form.
 */
export const _Query = /* @__PURE__ */ targetQuery(defineQuery);

/**
 * `@Query.required` alone (see {@link _Query}).
 */
export const _QueryRequired = /* @__PURE__ */ targetQuery(defineRequiredQuery);

/**
 * `@Query.all` alone (see {@link _Query}).
 */
export const _QueryAll = /* @__PURE__ */ targetQuery(defineQueryAll);

/**
 * `@Query.ref` alone (see {@link _Query}).
 */
export const _QueryRef = /* @__PURE__ */ refQuery(defineRefQuery);

/**
 * `@Query.refRequired` alone (see {@link _Query}).
 */
export const _QueryRefRequired = /* @__PURE__ */ refQuery(defineRequiredRefQuery);

/**
 * `@Query.refAll` alone (see {@link _Query}).
 */
export const _QueryRefAll = /* @__PURE__ */ refQuery(defineRefQueryAll);

/**
 * `@Query.content` alone (see {@link _Query}).
 */
export const _QueryContent = /* @__PURE__ */ targetQuery(defineContentQuery);

/**
 * `@Query.contentRequired` alone (see {@link _Query}).
 */
export const _QueryContentRequired = /* @__PURE__ */ targetQuery(defineRequiredContentQuery);

/**
 * `@Query.contentAll` alone (see {@link _Query}).
 */
export const _QueryContentAll = /* @__PURE__ */ targetQuery(defineContentQueryAll);

/**
 * `@Query.contentTemplate` alone (see {@link _Query}).
 */
export const _QueryContentTemplate = /* @__PURE__ */ templateQuery(queryContentTemplate);

/**
 * `@Query.contentTemplateRequired` alone (see {@link _Query}).
 */
export const _QueryContentTemplateRequired = /* @__PURE__ */ templateQuery(queryContentTemplateRequired);

/**
 * `@Query.contentTemplateAll` alone (see {@link _Query}).
 */
export const _QueryContentTemplateAll = /* @__PURE__ */ templateQuery(queryContentTemplateAll);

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
export const Query = /* @__PURE__ */ Object.assign(_Query as unknown as SingleQueryDecorator<null, object>, {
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
  required: _QueryRequired as unknown as SingleQueryDecorator<never, object>,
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
  all: _QueryAll as unknown as <ElementType extends HTMLElement = HTMLElement, Target extends QueryTarget = string, Class extends CustomElement = CustomElement>(target: Target) => AccessorDecorator<Class, QuerySignal<QueryElement<Target, ElementType>[]>>,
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
  ref: _QueryRef as unknown as RefQueryDecorator<null>,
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
  refRequired: _QueryRefRequired as unknown as RefQueryDecorator<never>,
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
  refAll: _QueryRefAll as unknown as <ElementType extends Element = HTMLElement, Class extends CustomElement = CustomElement>(name: string) => AccessorDecorator<Class, QuerySignal<ElementType[]>>,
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
  content: _QueryContent as unknown as SingleQueryDecorator<null, QueryContentOptions>,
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
  contentRequired: _QueryContentRequired as unknown as SingleQueryDecorator<never, QueryContentOptions>,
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
  contentAll: _QueryContentAll as unknown as <ElementType extends HTMLElement = HTMLElement, Target extends QueryTarget = string, Class extends CustomElement = CustomElement>(target: Target, options?: QueryContentOptions) => AccessorDecorator<Class, QuerySignal<QueryElement<Target, ElementType>[]>>,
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
  contentTemplate: _QueryContentTemplate as unknown as <Params extends unknown[] = [], Class extends CustomElement = CustomElement>(name: string) => AccessorDecorator<Class, QuerySignal<TemplateRef<Params> | null>>,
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
  contentTemplateRequired: _QueryContentTemplateRequired as unknown as <Params extends unknown[] = [], Class extends CustomElement = CustomElement>(name: string) => AccessorDecorator<Class, QuerySignal<TemplateRef<Params>>>,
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
  contentTemplateAll: _QueryContentTemplateAll as unknown as <Params extends unknown[] = [], Class extends CustomElement = CustomElement>(name: string) => AccessorDecorator<Class, QuerySignal<readonly ContentTemplate<Params>[]>>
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
  return asQuerySignal(() => (getContentTemplate(element, name) ?? null) as TemplateRef<Params> | null);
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
  return asQuerySignal(() => requireContentTemplate<Params>(element, name));
}

/**
 * Reads the template passed as content to an element under a name, which has to be there.
 *
 * @template Params - The parameters of the template.
 * @param element - The component the template is passed to.
 * @param name - The name of the template.
 * @returns The template.
 * @throws When no template is passed under the name.
 */
function requireContentTemplate<Params extends unknown[]>(element: CustomElement, name: string): TemplateRef<Params> {
  const template = getContentTemplate(element, name);
  if (!template) {
    throw new Error(DEV_MODE ? `No template named '${name}' is passed as content to <${element.localName}>, as its required content template query needs` : `No template '${name}'`);
  }

  return template as unknown as TemplateRef<Params>;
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
  return asQuerySignal(() => (templates ??= getContentTemplates<Params>(element, name)) ?? NO_CONTENT_TEMPLATES);
}

/**
 * Creates the decorator of an accessor holding a query signal, given the function creating the signal on a component.
 *
 * The signal of an instance is created lazily, the first time the accessor is read, and kept in the storage of the
 * accessor: a query never read allocates no signal and observes nothing. Created once the component is rendered, it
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
  return (target, context) => {
    if (DEV_MODE) {
      registerQuery(context);
    }

    return {
      get(): QuerySignal<Value> {
        let signal = target.get.call(this);
        if (!signal) {
          signal = create(this);
          target.set.call(this, signal);
        }

        return signal;
      }
    };
  };
}

/**
 * Keeps the name of a query in the metadata of its class, for the devtools: nothing else tells the accessor of a query
 * from a getter of the application.
 *
 * @param context - The context of the decorator.
 */
function registerQuery({ metadata, name }: ClassAccessorDecoratorContext): void {
  const { [INTERNAL_QUERIES]: queries = [] } = metadata as Partial<WebComponentMetadata>;
  (metadata as Partial<WebComponentMetadata>)[INTERNAL_QUERIES] = queries.concat(name as string);
}

/**
 * Creates the decorator of an accessor holding the signal of a query of the DOM, given the function telling what the
 * query looks for (see {@link lazyQuery}).
 *
 * N.B. Deliberate, to save memory: what the query looks for is resolved once per accessor, the first time an instance
 * reads it, and kept in a variable of the decorator, since it is the same for every instance: only the signal is
 * created for each one. It is resolved then, not when the class is declared, so that a target that is not a component
 * nor a directive throws where the query is read, as it always did. Do not resolve it per instance.
 *
 * @template Value - What the query holds.
 * @template Class - The component declaring the accessor.
 * @param define - Tells what the query looks for.
 * @returns The accessor decorator.
 */
function definedQuery<Value, Class extends CustomElement = CustomElement>(define: () => QueryDefinition): AccessorDecorator<Class, QuerySignal<Value>> {
  let definition: QueryDefinition | undefined;
  return lazyQuery<Value, Class>(element => createQuerySignal<Value>(element, definition ??= define()));
}

/**
 * Creates the decorator of a query of the elements matching a target, given the function telling what it looks for: its
 * typed signatures are the ones {@link Query} declares.
 *
 * @template Options - The options of the query.
 * @param define - Tells what the query looks for, from its target and its options.
 * @returns The decorator, taking the target and the options.
 */
function targetQuery<Options>(define: (target: QueryTarget, options?: Options) => QueryDefinition): (target: QueryTarget, options?: Options) => AccessorDecorator<CustomElement, QuerySignal<unknown>> {
  return (target, options) => definedQuery(() => define(target, options));
}

/**
 * Creates the decorator of a query of the elements an element ref names, given the function telling what it looks for:
 * its typed signatures are the ones {@link Query} declares.
 *
 * N.B. The name of the ref is declared as soon as the decorator is created, when the class is declared, and not when
 * what the query looks for is resolved, the first time an instance reads it: the elements the ref names are registered
 * only from then on (see `_queryElementRef`), and an instance may read the query long after it rendered them. Do not
 * leave it to the resolution.
 *
 * @param define - Tells what the query looks for, from the name of the ref and the options.
 * @returns The decorator, taking the name of the ref and the options.
 */
function refQuery(define: (name: string, options?: QueryOptions) => QueryDefinition): (name: string, options?: QueryOptions) => AccessorDecorator<CustomElement, QuerySignal<unknown>> {
  return (name, options) => {
    _queryElementRef(name);
    return definedQuery(() => define(name, options));
  };
}

/**
 * Creates the decorator of a query of the templates passed as content under a name, given the function creating its
 * signal: its typed signatures are the ones {@link Query} declares.
 *
 * @param create - Creates the signal of the query on the component, from the name of the templates.
 * @returns The decorator, taking the name.
 */
function templateQuery(create: (element: CustomElement, name: string) => QuerySignal<unknown>): (name: string) => AccessorDecorator<CustomElement, QuerySignal<unknown>> {
  return name => lazyQuery(element => create(element, name));
}

/**
 * Tells what a query of the first element of a Shadow DOM matching a target looks for.
 *
 * @param target - A CSS selector, the class of a web component or the class of a custom directive.
 * @param options - What the query reads from the element.
 * @returns What the query looks for.
 * @throws When the target is a class neither decorated with `@WebComponent` nor extending `CustomDirective`.
 */
function defineQuery(target: QueryTarget, options?: QueryOptions): QueryDefinition {
  return { matcher: toMatcher(target, options?.read), many: false, scope: ROOT_SCOPE };
}

/**
 * Tells what a query of the first element of a Shadow DOM matching a target, which has to be there, looks for.
 *
 * @param target - A CSS selector, the class of a web component or the class of a custom directive.
 * @param options - What the query reads from the element.
 * @returns What the query looks for.
 * @throws When the target is a class neither decorated with `@WebComponent` nor extending `CustomDirective`.
 */
function defineRequiredQuery(target: QueryTarget, options?: QueryOptions): QueryDefinition {
  return { matcher: toMatcher(target, options?.read), many: false, scope: ROOT_SCOPE, required: 'No element matches the required query' };
}

/**
 * Tells what a query of all the elements of a Shadow DOM matching a target looks for.
 *
 * @param target - A CSS selector, the class of a web component or the class of a custom directive.
 * @returns What the query looks for.
 * @throws When the target is a class neither decorated with `@WebComponent` nor extending `CustomDirective`.
 */
function defineQueryAll(target: QueryTarget): QueryDefinition {
  return { matcher: toMatcher(target), many: true, scope: ROOT_SCOPE };
}

/**
 * Tells what a query of the first element of a Shadow DOM named by an element ref looks for.
 *
 * @param name - The name of the ref, without the `#`.
 * @param options - What the query reads from the element.
 * @returns What the query looks for.
 */
function defineRefQuery(name: string, options?: QueryOptions): QueryDefinition {
  return { matcher: toRefMatcher(name, options?.read), many: false, scope: ROOT_SCOPE };
}

/**
 * Tells what a query of the first element of a Shadow DOM named by an element ref, which has to be there, looks for.
 *
 * @param name - The name of the ref, without the `#`.
 * @param options - What the query reads from the element.
 * @returns What the query looks for.
 */
function defineRequiredRefQuery(name: string, options?: QueryOptions): QueryDefinition {
  return { matcher: toRefMatcher(name, options?.read), many: false, scope: ROOT_SCOPE, required: 'No element is named by the required ref' };
}

/**
 * Tells what a query of all the elements of a Shadow DOM named by an element ref looks for.
 *
 * @param name - The name of the ref, without the `#`.
 * @returns What the query looks for.
 */
function defineRefQueryAll(name: string): QueryDefinition {
  return { matcher: toRefMatcher(name), many: true, scope: ROOT_SCOPE };
}

/**
 * Tells what a query of the first element of the content passed to an element matching a target looks for: among the
 * children of the element and their descendants, by default.
 *
 * @param target - A CSS selector, the class of a web component or the class of a custom directive.
 * @param options - Restricts the query to the children of the element, and tells what it reads from the element found.
 * @returns What the query looks for.
 * @throws When the target is a class neither decorated with `@WebComponent` nor extending `CustomDirective`.
 */
function defineContentQuery(target: QueryTarget, options?: QueryContentOptions & QueryOptions): QueryDefinition {
  return { matcher: toMatcher(target, options?.read), many: false, scope: (options?.descendants ?? true) ? DESCENDANTS_SCOPE : CHILDREN_SCOPE };
}

/**
 * Tells what a query of the first element of the content passed to an element matching a target, which has to be
 * there, looks for: among the children of the element and their descendants, by default.
 *
 * @param target - A CSS selector, the class of a web component or the class of a custom directive.
 * @param options - Restricts the query to the children of the element, and tells what it reads from the element found.
 * @returns What the query looks for.
 * @throws When the target is a class neither decorated with `@WebComponent` nor extending `CustomDirective`.
 */
function defineRequiredContentQuery(target: QueryTarget, options?: QueryContentOptions & QueryOptions): QueryDefinition {
  return { matcher: toMatcher(target, options?.read), many: false, scope: (options?.descendants ?? true) ? DESCENDANTS_SCOPE : CHILDREN_SCOPE, required: 'No element matches the required content query' };
}

/**
 * Tells what a query of all the elements of the content passed to an element matching a target looks for: among the
 * children of the element alone, by default.
 *
 * @param target - A CSS selector, the class of a web component or the class of a custom directive.
 * @param options - Extends the query to the descendants of the children of the element.
 * @returns What the query looks for.
 * @throws When the target is a class neither decorated with `@WebComponent` nor extending `CustomDirective`.
 */
function defineContentQueryAll(target: QueryTarget, options?: QueryContentOptions): QueryDefinition {
  return { matcher: toMatcher(target), many: true, scope: options?.descendants ? DESCENDANTS_SCOPE : CHILDREN_SCOPE };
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
  return createQuerySignal(element, defineQuery(target, options));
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
  return createQuerySignal(element, defineRequiredQuery(target, options));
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
  return createQuerySignal(element, defineQueryAll(target));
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
  return createQuerySignal(element, defineRefQuery(name, options));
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
  return createQuerySignal(element, defineRequiredRefQuery(name, options));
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
  return createQuerySignal(element, defineRefQueryAll(name));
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
export function queryContent<Value>(element: CustomElement, target: QueryTarget, options?: QueryContentOptions & QueryOptions): QuerySignal<Value | null> {
  return createQuerySignal(element, defineContentQuery(target, options));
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
  return createQuerySignal(element, defineRequiredContentQuery(target, options));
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
export function queryContentAll<Target extends QueryTarget, ElementType extends HTMLElement>(element: CustomElement, target: Target, options?: QueryContentOptions): QuerySignal<QueryElement<Target, ElementType>[]> {
  return createQuerySignal(element, defineContentQueryAll(target, options));
}
