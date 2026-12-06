---
paths:
  - "packages/core/**"
  - "packages/compiler/**"
  - "packages/ssr/**"
  - "packages/ssr-compiler/**"
---

# Template runtime model

Compiled templates are imperative JS mounting real DOM nodes through core's scopes (`core/src/utils/context/context.util.ts`). `ssr-compiler` output uses the same scopes, layouts and core functions but writes strings into `out` (promises for async parts), reads every signal once and binds no listener. Client and server must render the same HTML: change both generators together. N.B. Most choices below save memory per instance: keep them.

## Scopes

- A scope (`_Context`) is a plain array of the exact length of its layout (`_ScopeLayout`, a shared module constant), created by `_scope(parent, layout, nodeStrategy?, component?)`. Slots: header (`HEADER` = compiler's `SCOPE_HEADER` = 5: `PARENT`, `PARENT_NODE`, `COMPONENT`, `CLEANUP`, `LAYOUT`), variables (`@let`, `@for` variables, template parameters, refs, `@catch` error), top nodes, binding sites, inline-branch areas, one container of `CONTAINER_SLOTS` (3) per block, those inside its elements included. Header and container size are duplicated in compiler and core: change both.
- Never add a slot or a per-scope flag: per-scope state goes in side collections (hydration strategy in a `WeakMap`, scopes a refresh visits in a `Set` emptied at its end, leaving scopes in a `WeakSet`, which a scope leaves when it is cleared: a weak collection gives back the room of an entry only when the entry is deleted).
- `CLEANUP` holds what the compiler does not know (listeners, directives, components created by code, bindings of runtime scopes): one item, then an array of their exact number, replaced by `concat` at each cleanup added up to `EXACT_CLEANUPS` (16) and growing by itself past it (`pushCleanup`: a `push` into an exact array reserves sixteen more slots). Whatever walks the cleanups goes through `forEachCleanup`, which follows the array replacing the one it reads. A cleanup is a function, a `Binding` (`reads`), a `ScopeHolder` (`scope`) or an object with `dispose()`: the state objects of the runtime (`DeferRun`, `HydrateRun`, `StructuralElement`, `AppliedDirective`, the `Effect` of `this.effect()`) are registered themselves, never a closure calling them.
- A block has no object: its state is its container (`CONTENT`, `BRANCH` or `KEYS`, an array there telling a `@for`, `POSITION`). The runtime never writes the config constants: state lives in containers and run objects. The blocks waiting for something (`_defer`, `_hydrate`, an element with structural directives) add one state object, which is their cleanup.
- An `@if`/`@switch` branch with no variables, blocks, directives or conditional bindings renders inline (`rendersInline`): no scope; its nodes, bindings and cleanups go in an area of the holding scope sized for its largest inline branch (`clearInline`). Both generators follow the same rule.
- No children list: `clear`, `refresh`, `setNodeStrategy` walk the containers (`forEachChild`). Runtime scopes outside containers (conditional-binding branch, a `createComponent` component) are held by a `ScopeHolder` cleanup. An instance of a template rendered outside of the scope declaring it (a content template or `TemplateRef` input another component renders) lives in the renderer's container, its parent the declaring scope: `holdInstance` registers it in `heldInstances` (a `WeakMap` by declaring scope, looked up only while `heldCount` is above 0) so a refresh of that scope reaches it; its `HeldInstance` cleanup unregisters it.
- `utils/context` functions take the scope first: no methods, no lookup by name. Variables are addressed by `(depth, slot)` (compiler's `CompilerContext.addressOf`). A ref or `@let` declared before its value holds `UNINITIALIZED` (`_declare`), and `_read` throws a `ReferenceError`.
- An event handler is a module function bound with its context (`TemplateListener`), reading variables when the event fires.

## Bindings and refresh

- A compiled binding is a binding site (`_bindSite(scope, site, target?)`): its constant carries `update(scope, target, site)`, `effect` (slot, `null` while it reads no signal) and `target` (slot of its node, only when it reads variables). Runtime scopes use `_bindEffect(context, callback, …args, reads?)`, kept in `CLEANUP`. Always a module callback plus arguments, never a closure; expressions are called `expression.call(context[COMPONENT], context)`.
- An effect whose own run writes one of its sources is not run again (the signals do not notify a computed of what changes while it computes), but hears the next changes: a Computed source the write left stale is re-armed (`#changedWhileComputing`, `#rearmStale` of the polyfill) to tell its next change. What decides a render and the render stay apart. An element with structural directives evaluates each `shouldRender` in an effect keeping its outcome in a field (`StructuralElement`, the evaluation of its first directive too; `StructuralDirectiveRun` for the others), and an outcome that changes queues the update of the element with `queueUpdate(update, argument)` of `utils/effect-queue`: two entries of the queue of the effects, run in order in the same microtask once the effect that queued them is over. No flag signal, no second effect.
- The first run is synchronous (`_runBinding`): if it read a signal its node becomes the effect, read again at once (a source may have changed during the run); otherwise dropped.
- Variables are plain values, never signals. A scope whose variables change writes them with `update` (`Object.is`) and calls `refresh(scope, ids)`: bindings of the scope and descendants reading those ids rerun, deciding again whether they are effects; nested refreshes merge ids; no scope refreshed twice per pass. A signal change runs only its effects, never a refresh.

## Nodes

- An element opens no context: its children render in its context and are cleared with it. Only children declaring names (structural-directive content, `STRUCTURAL_LAYOUT`) or with another strategy get one.
- A scope tracks only its top nodes, all in one parent (`PARENT_NODE`), each in its compiler-given slot (`trackNode`). `_for`, `_defer`, `createComponent` read those slots: never give a slot to a node inside an element.
- Dynamic content is inserted before a `Comment` anchor. The last block of a parent with no anchor (root, element children, content of a `last` block) has none: `last: true` (`isLastRenderedChild`; server `ServerParent.end`) appends, and `ClaimNodes` adopts it from its opening marker alone. Only the compiler decides it, never in a `@for` body or template content.
- Helpers never create nodes nor branch on hydration: they ask `getNodeStrategy(context)` (`CREATE_NODES`, or `ClaimNodes` adopting server HTML in a component's first render), chosen once per component and per block; `ClaimNodes.end` gives `CREATE_NODES` to the whole tree.
- A customized built-in element (`RenderElement.is`) is created with `{ is }` plus the `is` attribute, adopted only where the server node has the same tag and `is`.
- Effects write the DOM only when the value differs, so adopted nodes are not rewritten.
- Element scopes (`createScope`): an element (or directive) is created in the scope its constant names, else in its component's scope when that holds the tag, else globally (`_elementScope`); in a `@try` the scoped constructor's error is read from `window`'s `error` event (`createScopedInTry`). A component's scope is its element's registry (`WeakMap` registry → scope), never a slot. The server writes `data-xd-scope` on scoped elements and `shadowrootcustomelementregistry` on the shadow root of a scoped component or of a template naming a scope (`render.scoped`); `claimShadowRoot` then assigns the registries (`initializeRegistries`).

## Clearing

- `clear(scope, detach = true)`: only the highest scope cleared removes nodes (a `ScopeHolder` always removes its own).
- `clear(scope, true, holder)` (`_if`, `_for`, structural elements) keeps top nodes registered with `onLeave` until their promise settles (`LEAVE_TIMEOUT`); the rest is disposed at once. `_for` and queries skip leaving nodes.
- `CustomElement` clears its root with `clear(false)`: a removed component is destroyed; reinserted, it empties its shadow root and renders again.

## Templates

- A template takes no slot: `@render` carries `depth`. `_templateRef` is frozen and one per template and scope (`WeakMap`), so an input bound to it is not set again.
- `@render` of an expression (`_runRender`): template kept in `BRANCH`, instance replaced when it changes, nothing for `null`/`undefined`, the server `<!---->` passed over. An update writes only as many arguments as the template has parameters (a template given as a value may declare fewer, as the type-check allows): the slots after them hold its variables and nodes.
- Content templates are given to the element (`_setContentTemplates`) before `connectChild`, like inputs, so queries see them from the first render; `_ssrComponent` does the same, `_ssrIsland` rejects them. Descriptors `{ name, template, attributes? }` are the same on both sides; names may repeat. A standard `<template>` gets its static `content` only when empty.

## Hydration and SSR blocks

- `_hydrate` with server HTML: content stays inert (events recorded) until a trigger, then `ClaimNodes(host, true)` adopts it quietly (no mismatch warnings) and events replay. Without server HTML triggers do not count: content renders once its modules load. `never` returns before arming and recording, for good; the template wins over the decorator. An element with `data-xd-hydrate` waits for its trigger (`deferElementHydration`) unless inside a `@hydrate`.
- Prefetch loads are memoized and silent on failure, while the failed load of the trigger hydrating the content is reported (`reportError`) and leaves it inert; `hover` listens in the capture phase, armed before the recording stops events.
- Event contract (`ssr/src/utils/event-contract`): an inline script needing no runtime, recording on the document and every shadow root, queue on `window[_EVENT_CONTRACT_KEY]` (declared in `core/src/window.d.ts`). The first use stops it (`takeContractEvents`), or events would replay twice; replay runs in a microtask after a hydration. `data-xd-submit` is the only HTML mark (preventing a submission cannot wait).
- `_client` replaces the server `@placeholder`, content created with `CREATE_NODES` (`CREATE_NODES.replace` is a no-op, so no helper branches).
- `data-xd-client` (`ssr: { render: false }`, or a template-less customized built-in): no declarative shadow root; waits for its parent like an adopted element, then renders with `CREATE_NODES`. A static component has no class in the browser; its interactive children hold `data-xd-inputs` and hydrate as roots.
- A mismatch is recovered per block or element with `console.warn`, never by re-rendering the page.

## `@try` and `@defer`

- `_try` renders inside a scope (`openTryScope`) collecting every context created meanwhile; if the first render throws they are cleared in creation order and `@catch` renders outside. Only the first render is caught, components' code included (`_createElement` constructs with `new`, `connectChild` rethrows via `runConnection`); not components inserted by other code nor constructors run during hydration. With server HTML a throw empties the rest with a warning; a server `@catch` is removed silently and the block renders from scratch.
- `_defer` keeps its state in a `DeferRun`, its own cleanup in the scope holding the block, unregistered once the last part is shown (`release`); its triggers are an `ArmedTriggers` (`models/armed-triggers`, the listener of the events too) of literal handles disarmed by module functions, the `idle` ones sharing one `requestIdleCallback` and the `visible` ones one `IntersectionObserver` per options object; `when` is a binding of `utils/when-binding`. Never a closure per block.
- `_defer` adopts the server `@placeholder`, arms triggers in a microtask after the template renders (refs are read then), then swaps parts with `CREATE_NODES`; a failed load shows `@error`, or the placeholder again with the error reported (`reportError`). `interaction` listens in the bubbling phase, so placeholder listeners run first.

## Inputs and attributes

- Inputs are set by property name, never alias, all through `_updateInput`/`inputOf` (`createComponent`, `renderToString` too: one check of the names). On an undefined element the property is assigned and read at upgrade; a directive or constructed component not declaring the input throws. Host directives' inputs are set by exposed name into the directive; on an undefined element the value waits in a `WeakMap`, never on the element.
- An input with `attribute` of `@Property`: its static template value is written into the attribute (`_setAttributeInput`) and converted by `attributeChangedCallback`, before the upgrade and on the server too (`ServerHTMLElement` calls it); an adopted attribute already holding it writes the input directly.
- `_setProperty` and variants only write attributes (`_attributeValue`: `null`/`undefined` remove, boolean adds empty or removes, `"true"`/`"false"` on `aria-*` and enumerated attributes); an input found there throws.
- URLs: both generators flag an expression bound to a URL attribute (`holdsUrls`; not an input) with `url: true`, plus `resource: true` when it loads a resource on its tag (`isResourceUrlAttribute`, `is` ignored). `_checkUrl` applies `SECURITY` (the project's `urls`/`resourceUrls`: `'remove'` default → `null`, warning only in `DEV_MODE`; `'warn'`; `'off'`; `trustedOrigins`); a `TrustedUrl` passes. Server: `_ssrAttribute(name, _checkUrl(…))`; host attributes: `checkHostUrl`. N.B. Deliberate: compiled code holds no option, so a library's components follow the project using them; never bake a `security` option into generated code.
- With no items and an `@empty`, a `@for` container holds the `@empty` scope in `CONTENT` with `KEYS = null`.

## Styling and shared attributes

- `class`/`style`/`part` merge key by key (`utils/styling-state`; `part` written through the attribute text by `writeToken`, since the server and happy-dom lack `Element.part`). Levels: template (0), directives (1: host directives in declaration order, then template ones by `order`, later wins), component (2). Per key the strongest source with an opinion wins; single keys beat strings within a level; `null`/`undefined` are no opinion, `false` an absent class.
- Sources writing different keys write directly, only changed keys, with no state. An element keeps its sources in one record (`ElementSources`, the single `WeakMap` of `utils/element-sources`; none when only its template writes).
- `_prepareStyling` marks `class`/`style`/`part` when another source is possible, from the compiler's `styling` flags: `1`/`2`/`4` another template source, shifted by `STYLING_SHIFT` (3, duplicated in compiler and core) for the component or directives, `8` for branch directives; also structural directives, host styling, an undefined custom element or unregistered directive.
- A `StylingState` is created only when two sources have an opinion on the same key (`sharesNewKey`), or at once for a branch binding, and stays: an exact array, strongest first; opinions are computed from values, never kept. Every write compares the DOM first (hydration writes nothing); a key loses its value only if the sources made it present. A whole `style` text is written with `style.cssText`, never `setAttribute('style')`, which a CSP without `'unsafe-inline'` blocks. Kept strings are interned (`internStyling`).
- Other attributes merge whole with the same levels (`utils/attribute-state`). An `AttributeState` exists only for an attribute two levels write: the `RenderElement.shared` names (`_prepareAttributes`), or a second host run. `false` is a value; an attribute is removed without opinions only if the sources gave it a text before. Only `shared` attributes look a state up; `attr.x` never looks an input up.
- Server: `_ssrStartTag` and the component writers create the three styling states before the bindings and merge every attribute (`_mergeAttributes`), so precedence matches the client whatever the order. `ServerStyleDeclaration` parses and serializes like a browser and ignores a value a `;` would end.
