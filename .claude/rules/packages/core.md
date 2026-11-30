---
paths:
  - "packages/core/**"
---

# @xaendar/core

Runtime primitives for authoring components, plus the runtime of compiled templates (`src/utils/`, see `template-runtime.md`).

## CustomElement and customized built-ins

- `CustomElement` keeps its lifecycle callbacks private and has no `attributeChangedCallback` (`@WebComponent` gives one only to a class with `attribute` inputs). Its fields are only `declare`d and set by `[INITIALIZE]()`, which its constructor calls: never a field initializer, which only its own constructor would run.
- Shadow root: always `mode: 'open'` (queries, hydration triggers, the event contract and tests read `element.shadowRoot`), the other options from `shadowRoot` of `@WebComponent` (`INTERNAL_SHADOW_ROOT`). A declarative shadow root is kept as the server wrote it, never `attachShadow` on it.
- Customized built-in elements (`extends`): `customElementOf(Base)` returns `class extends Base` whose constructor calls `[INITIALIZE]` and whose prototype holds `CustomElement.prototype`'s descriptors, one class per native class (a `WeakMap`, `HTMLElement` → `CustomElement`): the class body is written once, in `CustomElement`. `instanceof CustomElement` holds through its static `Symbol.hasInstance` (`INITIALIZE in value`; subclasses keep the ordinary check).
  - A shadow root only with a template: a template-less one has `_root` `null` and runs `_start` alone; one declaring `shadowRoot` without template throws in the `@WebComponent` initializer.
  - `getExtendedTagName` gives `createComponent` the tag and `is`, and `@Query` the selector `tag[is="…"]`. `_createElement` also writes the `is` attribute, so the DOM matches the server's and CSS selectors find it. Not allowed in `createScope`.
- `effect()`/`createComponent()` of `CustomElement`/`CustomDirective` and the standalone `createComponent` go through `_getComponentRuntime()`, which `@xaendar/ssr` swaps (`_setComponentRuntime`: effects off, components constructed without rendering): never call `effect`/`_createComponent` directly.

## Decorators

- Stage-3 `accessor` decorators, not `experimentalDecorators`. `@Property`, `@Model`, `@Event` and `@Query` create the instance's signal, model or `Output` lazily in the `get` they return, kept in the accessor's private storage: never in a decorator variable, which runs once per class and would be shared by every instance. The `init` of `@Property`/`@Model` allocates only for an own property assigned before the upgrade (moved into the input, since it would shadow the accessor). Host directives check exposed inputs and events in the metadata (`INTERNAL_ALIAS_TO_ATTRIBUTE`, `INTERNAL_EVENTS` filled by `registerEvent`, `@Model` change events included).
- `@Property(value, { reflect })` declares a `@HostAttribute` on its accessor, so it follows every host attribute rule; the name is the string given, else `toKebabCase` of the alias or property; `class`/`style`/`part` are rejected; a structural directive throws at construction (initializer added only with `reflect`). Attributes write inputs only through `attribute`.
- `@Property(value, { attribute })` (`utils/attribute-inputs`): the conversion is given or deduced from `typeof` of the default (module functions, never closures); without a conversion, a `transform` or a default of another type throws, as does a directive. `_applyAttributeInputs` runs before `customElements.define`: `observedAttributes` = the class's own plus these, `attributeChangedCallback` = the shared `onAttributeChanged`, or one wrapper per class calling the class's own; a callback the framework gave a parent (`FRAMEWORK_CALLBACKS`) is inherited. The input is written as from outside (`INPUT_SIGNAL_SET_SYMBOL`), `null` resets it; a reflected input ignores the attribute when it equals `_attributeValue` of its value (its own reflection), so no state guards the loop.
- Native form callbacks of host directives (`utils/host-callbacks`), applied before `customElements.define` (when the browser reads them): declaring one sets the static `formAssociated`, and, unless the class chain declares it, a shared forwarder (`FORM_CALLBACKS`, never per class) calls it on every host directive declaring it. Throws with `extends`. `CustomElement` has no form members: `FormAssociatedDirective` of `@xaendar/forms` holds them.

## Host directives

- Inherited: `_resolveHostDirectives` resolves them once per class (a `WeakMap`), the parent's first, reading only the class's own `Symbol.metadata`; called before `customElements.define`, so errors throw at registration.
- The chain and its host directives are one namespace: a directive once; an exposed input not named like an input, a member (`in prototype`, `HTMLElement` included) or another exposed input; an exposed event not named like an event of the class or another exposed one (messages of the `describe*` of `@xaendar/internals`, shared with the compiler's `findHostDirectiveErrors`). Fields exist only after the subclasses' constructors: `_connect` checks them once per class (`_checkExposedFields`, a `WeakSet`).
- Each exposed input gets one accessor on the prototype of the class declaring the exposure, per directive class and property, for code outside templates; nothing per element; the exposed events map is shared. Generated code never uses it: the `_set*ExposedInput` setters write into the directive and, before the upgrade, keep the value in `PENDING_INPUTS` (a `WeakMap`); `_createHostDirectives` takes the own properties, then those values.

## Signals, queries, content templates

- A query signal registers its connection hooks when created, and starts at once when created after the element ran them (`[IS_RENDERED]()`).
- A model shares prototypes instead of fields (`createModelPrototype` → `MODEL_PROTOTYPE` → the input prototype), costing what an input costs; `set` dispatches `<name>Change` only when the value changes, quiet with `INPUT_SIGNAL_SET_SYMBOL`.
- `computed(fn, { writable: true })`: three signals only when asked, so every other computed stays one; a set value keeps a flat snapshot `[signal, value…]` of `introspectSources(source)` and is read until one of them holds another value (`Object.is`), never by counting runs (a `Computed` without sinks runs at every read) nor through the polyfill's internals (native signals lack them).
- `asReadonly()` returns `this` typed `ReadonlySignal`: no wrapper and no runtime check, which would cost a signal per call; the protection is the type-check's. `ReadonlySignal` and `WritableComputed` are among the compiler's `SIGNAL_EXPORTS`.
- Content templates: one exact array per element in a `WeakMap`; `contentTemplateAll` computes its frozen result at the first read once templates are passed (the shared `NO_CONTENT_TEMPLATES` before or when none).
- `CustomElement` is merged with an interface at the end of its module typing `addEventListener`/`removeEventListener` by `ElementEventMap<this>` (generic overloads kept; no code, a lint exception on both declarations); `buildLibrary` writes the JSX/Vue declarations on `ElementEventMap`/`ElementProperties`. `createComponent` types model change events with `ModelChangeListeners`, a mapped type over event names (an `as` clause over `keyof Target` loses the listener types).

## Lifecycle, stylesheets, registration

- `onLeave` goes through `_ComponentRuntime` (no-op on the server). `CustomDirective.afterRender` of host directives runs at the end of `_connect`, after `_bindHost`, before the component's own `afterRender`; of template directives right after `DIRECTIVE_CONNECT`.
- `CustomElement` connects through `runConnection`, so a component's error inside a `@try` is thrown by the template.
- Stylesheets: project styles then `styleUrl`; `adoptStyleSheets` puts its own first, then the sheets other code adopted (by identity), so a reconnection never drops them nor doubles its own.
- A selector already taken by another class stays to it: `@WebComponent`/`_defineDirective` skip the registration, warning in `DEV_MODE`; the class is used through a scope. Only a class of the same file replaces it (`isSameSource`, the `DEV_SOURCE` static the dev server writes), never one named alike: two versions of a library have classes with the same name.
- `createScope`: a frozen `ElementScope`, elements defined in a `new CustomElementRegistry()` (throws without `initialize`: no scoped registries, polyfill), classes told without importing the models (`INITIALIZE` / `DIRECTIVE_CONNECT in prototype`: template modules import it). Names kept in `scopes` for hydration (a scope created again replaces it, warning in development).
- `DEV_MODE` checks: `_assertPortable` (`@@portal`) throws for an element in a `@for` row (`isForRow`: a container whose keys are an array); `_checkGlobals` logs each component or directive a template uses without a scope whose name another class holds globally (the compiled module calls it once evaluated).

## Build flags and security

- `HYDRATION` guards every hydration path in always-bundled code: `typeof __XAENDAR_HYDRATION__ !== 'boolean' || __XAENDAR_HYDRATION__` (build-tools: whether the project has `ssr`; `true` in tests and on the server). Read the constant directly in conditions (`HYDRATION && …`): through a function the bundler no longer folds it. `DEV_MODE` likewise with `__XAENDAR_DEV__`, falling back on `process.env.NODE_ENV`.
- `SECURITY` reads `__XAENDAR_SECURITY__` (the `xaendar.json` defaults where undefined): the project's, whoever compiled the component. `@HostAttribute` throws for `describeUnsafeAttribute` at declaration, `registerHostAttributes` for `describeUnsafeElementAttribute`, `applyHostAttribute` checks URLs. `TrustedUrl` is a class (`instanceof`). `sanitizeUrl`/`sanitizeResourceUrl` apply the checks always, whatever `urls`/`resourceUrls` say.
- Every `innerHTML` the runtime writes goes through `toTrustedHtml` (`utils/trusted-html`, policy `xaendar#template`), never exported: a pass-through policy reachable by any code would turn unsanitized HTML into `TrustedHTML`.

## Contract with `@xaendar/ssr`

- `@xaendar/ssr` imports `_`-prefixed internals and the `Render*` types: both are released together (exact peerDependency). `renderToString` sets inputs through `_updateInput`, checked as in templates.
- `CustomElement` sets the inputs of `data-xd-inputs` before `onInit`, only while it hydrates and only into input signals (`isInputSignal`, exposed inputs included): any other name throws, never assigned to the element, since HTML injected with the attribute would write any property (`innerHTML`, `__proto__`). `getTransferState` reads through `_ComponentRuntime`.
- Hydration: `claimShadowRoot` removes the leading server `<style>`s (no template renders one): the stylesheet, adopted instead, and the `<style data-xd-style>`, after copying each rule into the inline style of the elements holding `data-xd-style="<index>"` (`adoptServerStyles`, through `cssText`). An element no component adopts (a page root, `<style>` right before it; an island, the static root's `<style>`, which stays) does it in `_connect` (`adoptHostServerStyle`). An element inside another component's shadow root waits for that component's `ClaimNodes.mount` to call its `[HYDRATE]`, unless it holds `data-xd-inputs`; both wait for a `data-xd-hydrate` trigger.
- `@xaendar/core/testing` shares core's state; importing it sets `playthrough`, so pages outside tests register no defer block.
