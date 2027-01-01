# `@xaendar/core`: decorators

`@WebComponent`, `@Property`, `@Model`, `@Event`, `@Query` and its variants, `@HostAttribute`, `@HostListener`, `@Directive`, and the types they use. The classes, `createComponent`, scopes and URL trust are in `core.md`.


### WebComponent (decorator)

```ts
@WebComponent({ selector: 'x-y', extends?: 'button', hostDirectives?: [Tip, { directive: Tip, properties?: [{ name: 'text', alias: 'hint' }], events?: ['shown'] }], ssr?: { hydrate?: 'load' | 'idle' | 'visible' | 'interaction' | 'hover' | 'never', render?: false, static?: false }, shadowRoot?: { delegatesFocus?: boolean, slotAssignment?: 'named' | 'manual', serializable?: boolean }, styleUrl?: './x.css' | ['../../styles/base.css', './x.css'], templateUrl: './x.xd.component.html' })
```

Defines a class extending CustomElement as a custom element, with its compiled template and its stylesheets (`.css`, `.scss`, `.sass` or `.less`): `styleUrl` is one path or an array literal of paths, adopted in their order after the project's `styles` of `xaendar.json`; each file is one `CSSStyleSheet` shared by every component listing it (prefer it to a Sass `@use` of a base in many components, which copies it into each); an empty array or a file listed twice fails the build. Stylesheets other code adopts in the shadow root are kept after them. The options must be string literals; `hostDirectives` an array literal. The class must be declared in a file ending with `.xd.component.ts`; the decorator is not inherited.

`extends` makes a customized built-in element: the tag of the native element it extends, whose class the component extends through `customElementOf` (`customElementOf(HTMLButtonElement)` for `button`; `CustomElement` for a tag whose class is `HTMLElement`, as `section`, `nav`, `article`). Templates write it with that tag and the selector as a static `is` (`<button is="copy-button">`); `createComponent` creates it so, `@Query(Class)` finds it as `button[is="copy-button"]`, `instanceof CustomElement` holds. `templateUrl` and `styleUrl` are optional, and allowed only on a tag accepting a shadow root (`article`, `aside`, `blockquote`, `body`, `div`, `footer`, `h1`–`h6`, `header`, `main`, `nav`, `p`, `section`, `span`): the template renders into the shadow root. On any other tag the component renders nothing: it adds its inputs, events, host bindings and host directives to the native element, whose content is the one its tag holds. The server writes a template-less one as `<button is="copy-button" data-xd-client="">`, hydrated when its parent is. Safari supports no customized built-in element: `main.ts` awaits `loadBuiltInElements(() => import('@ungap/custom-elements'))` of `@xaendar/core/polyfills` after `loadSignals()` and before `import('./bootstrap')`, which downloads the polyfill only there and makes it work with the server rendering and `onDestroy`; never import the polyfill by itself.

`hostDirectives` lists custom directives applied to every instance of the component, on its own element. An entry is the class of the directive, or an object with the class (`directive`) and the `properties` and `events` of the directive the component exposes, each as `'name'` or as `{ name, alias }`: an exposed input is bound from the templates using the component, an exposed output is dispatched on it. The events not exposed are not dispatched. Code outside the templates sets an exposed input as an input of the component (`element.label = …`, an accessor of its class); the templates write it into the directive. A subclass inherits the host directives of its parent, applied before its own. The classes of the chain and their host directives are one: a directive is listed once, an exposed input has no name of an input or member of the component nor of another exposed input, an exposed event no name of an event of the component nor of another exposed event; the build reports it, the class throws it when registered. Templates cannot name the class, so expose the instance as a member (`public readonly tip = this.hostDirectives.get(Tip)`, a field of the subclass) to use it in the template.

`ssr.hydrate` decides when the elements of the component rendered on the server hydrate: `load` (default) as soon as they can, `idle`, `visible` (in the viewport), `interaction` (first event on them), `hover` (pointer over them, or focus entering them), `never` (they stay the HTML of the server for good, no event recorded; instances the browser creates render as usual). Until then they show the HTML of the server and the events on them are recorded, then replayed. A `@hydrate` block holding the element decides in its place; a component rendered in the browser renders at once. `ssr.static: false` keeps a component in the bundle of the browser where the build would find it static; `true` is not a value. `ssr.render: false` renders the component only in the browser, as a `@client` around each of its elements: the server writes its empty element, runs none of its code and does not evaluate its module for the templates rendering it; it takes no `hydrate: 'never'`. `ssr` must be an object literal and `render` the literal `false`, since the plugin reads them from the source code. Declaring any of these keeps the component in the bundle.

`shadowRoot` holds the options of the shadow root the template renders into (`ShadowRootOptions`, the `ShadowRootInit` of `attachShadow` without `mode`): the mode is always `open`, since the framework reads the root through `shadowRoot` (queries, hydration). `delegatesFocus: true` for a component wrapping an `<input>` or a `<button>`: `element.focus()`, a click on a non-focusable part and its `<label>` move the focus to the first focusable element of the template, and `:focus` matches the host meanwhile. `slotAssignment: 'manual'` assigns no child by `slot`: the component calls `assign()` on a `<slot>` it queries (`@Query<HTMLSlotElement>('slot')`, in an effect of `afterRender`) to project children by state. `serializable` keeps the root in `getHTML({ serializableShadowRoots: true })`. `clonable` is not an option (the decorator throws): a clone would hold a copy of the rendered root, which the component could not tell from the server's; a clone renders its template into a root of its own. The server writes them on the declarative shadow root (`shadowrootdelegatesfocus`, `shadowrootslotassignment="manual"`, `shadowrootserializable`), but assigns no slot (HTML cannot write the assignments of `assign()`): manual slots show nothing until the component hydrates. Content that must show in the HTML of the server takes named slots instead (a different `slot` on each child, `<slot name="panel-{ active() }">` in the template). A customized built-in element declares `shadowRoot` only with a template: the registration throws otherwise.

### Property (decorator)

```ts
@Property(defaultValue?, { alias?, transform?: (value: In) => T, equals?, watched?, unwatched? }) accessor name!: InputSignal<T, In>
```

Declares an input. The accessor holds an InputSignal, set by the bindings of the parent template (or by `createComponent`) and by assignments to the property of the element from outside (`element.name = value`, in TypeScript through `ElementProperties` below, also before the element is defined), never by attributes. Templates, `createComponent` and `renderToString` bind an input declaring `alias` only by its alias, which the accessor declares in its type (`Aliased<InputSignal<T>, 'alias'>`, or the decorator does not compile); `element.name` from outside uses the name of the property. `transform` converts every bound or assigned value, not the default; templates, `createComponent` and `renderToString` take the type it accepts, `In`, which the accessor declares (`InputSignal<number, string>`) when it differs from `T`, or the decorator does not compile. `equals` compares the transformed value with the current one (`Object.is` by default). A conditional binding that stops holding resets the input to its default. Only the input writes the attribute it is reflected on (`@Reflected`), and an attribute writes it only with `@Attribute`: see them below.

### Property.required (decorator)

```ts
@Property.required({ alias?, transform?, equals? }) accessor name!: InputSignal<T, In>
```

Declares an input that every use of the component must bind, in every branch of a conditional binding. Checked at compile time in the templates; `createComponent` throws when no group without `condition` binds it, `renderToString` when its `inputs` leave it out.

### Attribute (decorator)

```ts
@Attribute(option?: string | ((value: string) => In)) @Property(defaultValue) accessor name!: InputSignal<T, In>
```

Lets an attribute of the element of a component write the input, in any HTML (`index.html`, a CMS, another framework, `setAttribute`): `@WebComponent` adds it to `observedAttributes` and gives the class an `attributeChangedCallback` (calling the class's own, if any). Written above the `@Property` or `@Model` of the input (decorators apply from the bottom): below it, or on an accessor without input, it throws when the class is defined and fails the build. Without argument the attribute is named after the alias or the property in kebab-case (`showValue` → `show-value`), a string literal names it in lowercase, as HTML writes it (`userId` → `userid`). The text is converted from the type of the default (boolean: present → `true`, whatever the text; number: `Number(text)`; string: as is), or by the function given (`@Attribute(value => new Date(value))`, its result checked against the type of the input), required for another default, a required input or a `transform`, or the class throws when defined. A removed attribute resets the input (so boolean inputs read from attributes default to `false`); with `@Reflected` on the same attribute they never echo each other. In a template, a static value of such an input (`value="3"`, or bare `compact`) is written into the attribute and converted, on the server too, and not type-checked as a string; an expression sets the property as usual. Only components: a directive declaring it throws, exposed inputs of host directives are not written by attributes. Use it for the components meant to be used in HTML written by hand. Properties stay the way to give values (`el.items = list`, template expressions, `createComponent`): any type, typed, no conversion; attributes are for primitive configuration written in HTML (numbers, booleans, strings, keywords), never objects as JSON (parsed at every write, a new object each time for `equals`). The code observing attributes is bundled only by an application declaring one.

### Reflected (decorator)

```ts
@Reflected(name?: string) @Property(defaultValue) accessor name!: InputSignal<T>
```

Reflects the input on an attribute of the host, as a `@HostAttribute` on the accessor (same rules: boolean → empty attribute or none, `null`/`undefined` remove it, the template's `attr.x` wins, written by the server too). Written above the `@Property` or `@Model` of the input, like `@Attribute`. Without argument it is named after the alias or the property in kebab-case, a string names it in lowercase; not `class`/`style`/`part`, and never on a structural directive (throws). Only the input writes the attribute: an attribute in the HTML sets the input only with `@Attribute` too. Prefer it to `@HostAttribute('name')` stacked on a `@Property`, and never reflect large or non-primitive values. (Named `Reflected`, not `Reflect`, which would shadow the global `Reflect`.)

### Model (decorator)

```ts
@Model(defaultValue?, { alias?, equals?, watched?, unwatched?, event?: { bubbles?, cancelable?, composed? } }) accessor name!: ModelSignal<T>
```

Declares a model: an input (bound, assigned and reset as a `@Property`, without `transform`) that the class also writes with `set`/`update`, which dispatch on the host element (a directive: its element) a `CustomEvent` named `nameChange` (`aliasChange` with an `alias`, which the accessor declares: `Aliased<ModelSignal<T>, 'alias'>`), whose `detail` is the new value, only when it differs from the current one by `equals`. Setting it from outside (a binding, `createComponent`, `renderToString`, `element.name = v`) never dispatches. A parent binds both with `[(name)]="signal"`; `(nameChange)` is listened to like any event. `event` holds the options of the change event (by default it neither bubbles nor leaves the shadow root). Not on a structural directive. Costs per instance the memory of a `@Property`, less than `@Property` + `@Event`.

### Model.required (decorator)

```ts
@Model.required({ alias?, equals?, event? }) accessor name!: ModelSignal<T>
```

A model every use must bind, as `@Property.required`: `[(name)]` or `name="{…}"` count.

### Event (decorator)

```ts
@Event({ bubbles?, cancelable?, composed? }) accessor name!: Output<T>
```

Declares an output. dispatch(detail?, options?) dispatches a CustomEvent named after the accessor on the host element. The options of a single dispatch are an EventOptions instance (`new EventOptions({ composed: false })`), and a single argument is taken for the options only when it is one: any other value, a plain object with option keys included, is the detail. The options of the decorator are a plain object. The listeners run untracked: `this.effect(() => this.changed.dispatch(this.value()))` depends on `value` only.

### Query (decorator)

```ts
@Query('.selector' | ComponentClass | DirectiveClass) accessor name!: QuerySignal<E | null>
```

The first element of the shadow root matching a selector or a component class, kept up to date as a signal. With the class of a custom directive it holds the instance of the directive applied to an element (with `@@selector` or as a host directive), not the element.

With `{ read }` (single-element variants only, not `Query.all`, `Query.refAll`, `Query.contentAll`): `@Query('.help', { read: TooltipDirective })` holds the directive applied to the first matching element that has it, `@Query<HTMLButtonElement>(TooltipDirective, { read: 'element' })` the element a directive is applied to. `Query.required`, `Query.ref`, `Query.refRequired`, `Query.content` and `Query.contentRequired` take the option too (the content ones next to `descendants`).

### Query.required (decorator)

```ts
@Query.required('.selector' | ComponentClass | DirectiveClass) accessor name!: QuerySignal<E>
```

Like Query, for an element that is always there: no null in the type, and reading it throws when no element matches.

### Query.all (decorator)

```ts
@Query.all('.selector' | ComponentClass | DirectiveClass) accessor name!: QuerySignal<E[]>
```

Every element of the shadow root matching a selector or a component class, or every instance of a directive class.

### Query.ref (decorator)

```ts
@Query.ref<E>('name') accessor name!: QuerySignal<E | null>
@Query.refRequired<E>('name') accessor name!: QuerySignal<E>
@Query.refAll<E>('name') accessor name!: QuerySignal<E[]>
```

The element of the template named by the element ref `#name`, without the `#`; `refAll` holds one per row of the `@for` declaring it, `refRequired` drops null and throws when no element has the ref. Only the template of the component: never the content passed to it.

### Query.content (decorator)

```ts
@Query.content('.selector' | ComponentClass | DirectiveClass, { descendants?, read? }) accessor name!: QuerySignal<E | null>
```

The first element of the content passed to the component (its light DOM) that matches a selector or a component class, as Angular's `contentChild`: among the children and their descendants (`descendants: false`: the children only), in document order. The content counts whether a slot renders it or not; `slot` is an attribute like any other (`'[slot="footer"]'`). Never finds the fallback of the slots, nor the content another component forwards through a `<slot>` (it finds the `<slot>` element). Updated when elements are added or removed, not on attribute changes.

### Query.contentRequired (decorator)

```ts
@Query.contentRequired('.selector' | ComponentClass | DirectiveClass, { descendants?, read? }) accessor name!: QuerySignal<E>
```

Like Query.content, for content that is always there: no null in the type, and reading it throws when no element matches.

### Query.contentAll (decorator)

```ts
@Query.contentAll('.selector' | ComponentClass | DirectiveClass, { descendants? }) accessor name!: QuerySignal<E[]>
```

Every child of the component matching a selector or a component class, in document order, as Angular's `contentChildren`; with `descendants: true`, every matching element of the content at any depth.

### Query.contentTemplate (decorator)

```ts
@Query.contentTemplate<[item: Item]>('row') accessor row!: QuerySignal<TemplateRef<[item: Item]> | null>
@Query.contentTemplateRequired<[item: Item]>('row') accessor row!: QuerySignal<TemplateRef<[item: Item]>>
```

The template passed as content under its name, a `<template row(item: Item)>` written among the children of the component's element, as Angular's `contentChild(TemplateRef)`. Passed before the component connects and never changing: available from the first render (server and hydration included). The component's template renders it with `@render row()(item)`; `contentTemplateRequired` drops null and throws when none is passed. The parent's templates are type-checked against the type of the accessor, so the parent may write their parameters without type (`<template row(item)>`). Only a template of Xaendar passes one, nor can other code create a `TemplateRef`: a `<template>` of plain HTML, Angular, React or Vue is ignored without an error. A component meant for any host gives each row a slot instead, `<slot name="{ 'row-' + row.id }">{ row.name }</slot>`, filled by `<b slot="row-1">`.

### Query.contentTemplateAll (decorator)

```ts
@Query.contentTemplateAll<[row: Row]>('column') accessor columns!: QuerySignal<readonly ContentTemplate<[row: Row]>[]>
```

Every template passed as content under the name, in written order, as a frozen array (`[]` when none), computed once: Angular's `contentChildren(TemplateRef)` with data. Each `ContentTemplate` holds `template` (render with `@render column.template(row)`) and `attributes`, the static attributes of its `<template>` by name as written, in any case (`<template column(order) header="Total">` → `{ header: 'Total' }`, `''` for a bare one). The only query accepting a repeated name and attributes.

### ContentTemplate (type)

```ts
type ContentTemplate<Params extends unknown[] = []> = { readonly template: TemplateRef<Params>; readonly attributes: Readonly<Record<string, string>> }
```

A template read by `@Query.contentTemplateAll`, with the static attributes of its `<template>`; both frozen.

### ElementEventMap (type)

```ts
ElementEventMap<Element> = Omit<HTMLElementEventMap, output> & { [output]: CustomEvent<detail> } & { [`${model}Change`]: CustomEvent<value> }
```

The events of a component's element by name. Every class extending `CustomElement` types `addEventListener`/`removeEventListener` with these events (an interface merged with the class): `card.addEventListener('closed', event => event.detail.reason)` needs no cast; the generic overloads of `HTMLElement` stay.

### ElementProperties (type)

```ts
ElementProperties<Element> = { [input property]?: value it accepts (before transform) }
```

The inputs by property name (never alias), models included, as code outside the templates or React 19 assigns them. The accessor is typed `InputSignal`, so `card.size = 3` works at runtime but is a type error: write `Object.assign(card, { size: 3 } satisfies ElementProperties<CardComponent>)`.

### TemplateRef (type)

```ts
type TemplateRef<Params extends unknown[] = []> = { readonly __template: (...params: Params) => void }
```

A template declared by `<template name(…)>` as a value: read by an expression of the template declaring it (`input="{row}"`) or by `@Query.contentTemplate`, rendered by `@render value(args)` anywhere, its content reading the scope and the component declaring it. Type an input holding one as `@Property<InputSignal<TemplateRef<[item: Item]> | null>>(null)`. `__template` exists only in the types.

### HostAttribute (decorator)

```ts
@HostAttribute('aria-checked' | 'class' | 'class.on' | 'style' | 'style.width.px' | 'part' | 'part.selected') field = value | signal(…); get member(): T; accessor name!: InputSignal<T>
```

Binds an attribute, the class string (`'class'`), a class (`'class.name'`), the style string (`'style'`) a style property (`'style.name'`, with a unit of CSS `'style.width.px'`, or a custom property `'style.--accent'`), the part string (`'part'`) or a part (`'part.name'`, toggled as a class) of the host element: the component itself, or the element a custom directive is applied to (not on a StructuralDirective: type error). Decorates a non-static field, getter or accessor, `@Property` ones included to reflect an input. The member is read in an effect each time the element renders (a directive: after its onInit; a component: after the render and the query hooks, before afterRender): written again when a signal it reads changes, otherwise once; suspended with the element (removed with the DOM APIs), what changed meanwhile written at the resumption. A member holding a signal or any function is called. `null`, `undefined` are no opinion (removed when nothing else writes the attribute); a boolean adds it empty (`true`) or removes it (`false`), except on `aria-*` and enumerated attributes (`draggable`, `spellcheck`, `contenteditable`, `writingsuggestions`), which get `"true"`/`"false"`; other values `String(value)`. Template bindings follow the same rule. `class`, `style` and `part` are merged key by key with the template and the directives (template > directives > component; a single key > the string; `null`/`undefined` no opinion, `false` absent for a class): only this owner's keys are removed at the destruction (not while suspended), giving back the value below. Typed by the name: `'class'`/`'style'`/`'part'` take `string | null | undefined`, `'style.x.unit'` `number | null | undefined`, `'style.x'` `string | number | null | undefined` (or a signal / function returning them). Any other attribute is merged as a whole the same way, whatever the order the sources write in: the parent template (`attr.x`, or `x` when not an input) > the directives > the component, and at the destruction (not while suspended) only this owner's opinion goes away (an attribute nothing else writes is removed). Throws for an empty name, `'class.'`, `'style.'`, `'part.'`, a part holding whitespace, `,` or `:`, a style property that is not valid, a unit CSS does not have, the same class / property / string bound twice by the class, or a static member. A subclass declaring the same binding on the member it overrides replaces the parent's, unit included; on another member, a class/style property/part already bound throws.

### HostListener (decorator)

```ts
@HostListener('keydown' | 'window:resize' | 'document:click', { capture?, once?, passive? }) method(event?: KeyboardEvent): void
```

Listens to an event of the host element (component, or element of a custom directive; not StructuralDirective) with a non-static method taking no parameter or the event; with the prefix `window:` or `document:` it listens to the window or the document instead, for the same lifetime (any other prefix, as `htmx:load`, is part of the name). The event is typed by the name: `HTMLElementEventMap[name]`, `WindowEventMap`/`DocumentEventMap` after the prefix, `Event` for any other name (outputs, also the ones named like a native event: declare `CustomEvent<T>`); a narrower or broader parameter compiles, an unrelated one (`KeyboardEvent` on `click`) is a type error. A key event names its key after a dot, as in templates: `keydown.enter`, `document:keydown.escape`, `window:keyup.control.z`, `keydown.code.keya`: the method is called only for that key with exactly those modifiers, and receives a `KeyboardEvent` (typed by `keydown`/`keyup`), never for a `keydown` the input method takes. Window and document listeners are not in the event contract of `renderToString`. Added at the render / directive start (same timing as HostAttribute), removed at the destruction; while the element is suspended (removed with the DOM APIs) the host listeners stay and the `window:`/`document:` ones leave until it resumes. Hears native events, events dispatched on the element (the outputs of the component and of its directives included) and events bubbling from its content; from the shadow root only composed events (`click`, `keydown`, not `change` or child outputs). Replaces `addEventListener` in onInit + `removeEventListener` in onDestroy for the host, the window and the document. Throws for an empty name, nothing after the prefix (`window:`), a key event naming no key or a modifier that does not exist (`@HostListener('keydown.ctrl.s'): "ctrl" is not a modifier…`) or a static method. A subclass declaring the same listener on the method it overrides replaces the parent's (which would call the override too): one call per event.

### Directive (decorator)

```ts
@Directive({
  selector: 'exName'
})
```

Registers a class extending CustomDirective or StructuralDirective under a selector, used as @@selector or *selector.
