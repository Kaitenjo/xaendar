/**
 * Internal mapping from attribute aliases to property keys.
 */
export const INTERNAL_ALIAS_TO_ATTRIBUTE = 'aliasToAttribute';
/**
 * Internal metadata key holding the names of the properties of the inputs `@Property.required` declares.
 */
export const INTERNAL_REQUIRED_INPUTS = 'requiredInputs';
/**
 * Internal metadata key holding the inputs the attributes of the element of a component write, by the name of the
 * attribute (`@Attribute`).
 */
export const INTERNAL_ATTRIBUTE_INPUTS = 'attributeInputs';
/**
 * Internal metadata key holding the function giving the class of a component what writes its inputs from its attributes
 * (`_applyAttributeInputs`), set by `@Attribute`, so that only the applications declaring one bundle it.
 */
export const INTERNAL_APPLY_ATTRIBUTE_INPUTS = 'applyAttributeInputs';
/**
 * Internal metadata key holding the names of the events a class dispatches: the ones of its `@Event`s and the events of
 * change of its `@Model`s.
 */
export const INTERNAL_EVENTS = 'events';
/**
 * Internal metadata key holding the names of the queries of a component, written in development only, for the devtools.
 */
export const INTERNAL_QUERIES = 'queries';
/**
 * Internal metadata key holding the selector a web component is registered with (see `WebComponent`).
 */
export const INTERNAL_SELECTOR = 'selector';
/**
 * Internal metadata key holding the tag of the native element a customized built-in element extends, `extends` of
 * `WebComponent` (see `WebComponentOptions`).
 */
export const INTERNAL_EXTENDS = 'extends';
/**
 * Internal metadata key holding the host directives a web component is declared with (see `WebComponent`).
 */
export const INTERNAL_HOST_DIRECTIVES = 'hostDirectives';
/**
 * Internal metadata key holding the options of the shadow root a web component declares (see `WebComponentOptions`).
 */
export const INTERNAL_SHADOW_ROOT = 'shadowRoot';
/**
 * Internal metadata key holding the attributes and the classes a web component or a custom directive binds on its host
 * element (see `HostAttribute`).
 */
export const INTERNAL_HOST_ATTRIBUTES = 'hostAttributes';
/**
 * Internal metadata key holding the events a web component or a custom directive listens to, on its host element, the
 * window or the document (see `HostListener`).
 */
export const INTERNAL_HOST_LISTENERS = 'hostListeners';
/**
 * Internal metadata key holding the function binding the attributes a class declares with `@HostAttribute` on its host
 * element, set by the decorator (see `_bindHost`).
 */
export const INTERNAL_BIND_HOST_ATTRIBUTES = 'bindHostAttributes';
/**
 * Internal metadata key holding the function binding the classes, the style and the parts a class declares with
 * `@HostAttribute` on its host element, set by the decorator (see `_bindHost`).
 */
export const INTERNAL_BIND_HOST_STYLING = 'bindHostStyling';
/**
 * Internal metadata key holding the function adding the listeners a class declares with `@HostListener`, set by the
 * decorator (see `_bindHost`).
 */
export const INTERNAL_BIND_HOST_LISTENERS = 'bindHostListeners';
/**
 * Key of the trigger a `@WebComponent` declares in the metadata of its class (see `WebComponentOptions`).
 */
export const INTERNAL_HYDRATE = 'hydrate';
/**
 * Key of the `false` a `@WebComponent` rendering only in the browser declares in the metadata of its class (see
 * `WebComponentOptions`).
 */
export const INTERNAL_RENDER = 'render';
/**
 * Namespace for SVG elements.
 */
export const SVG_NS = 'http://www.w3.org/2000/svg';
/**
 * Namespace for MathML elements.
 */
export const MATHML_NS = 'http://www.w3.org/1998/Math/MathML';
/**
 * Namespace of the XLink attributes of SVG, `xlink:href` among them.
 */
export const XLINK_NS = 'http://www.w3.org/1999/xlink';
/**
 * Namespace of the `xml:` attributes, `xml:lang` and `xml:space`.
 */
export const XML_NS = 'http://www.w3.org/XML/1998/namespace';
/**
 * Key of the internal setter the template runtime invokes to give a directive the
 * element it is applied to, before starting it (see `CustomDirective`).
 */
export const SET_DIRECTIVE_ELEMENT = Symbol('SetDirectiveElement');
/**
 * Key of the internal setter a `CustomElement` invokes to give a host directive the events it exposes, as a map from the
 * name of the event the directive dispatches to the name it is dispatched with on the host (see `CustomDirective`).
 */
export const SET_DIRECTIVE_EVENTS = Symbol('SetDirectiveEvents');
/**
 * Key of the order of a directive among the ones of its element, which decides which one wins when two of them write the
 * same key of `class` or `style`, or the same attribute (see `toRank`): the host directives first, in the order the component
 * declares them, then the ones of the template, in the order they appear on the element.
 */
export const DIRECTIVE_ORDER = Symbol('DirectiveOrder');
/**
 * Key of the internal method the template runtime invokes to start a directive,
 * once its inputs have been bound (see `CustomDirective`).
 */
export const DIRECTIVE_CONNECT = Symbol('DirectiveConnect');
/**
 * Key of the internal method a component invokes on each of its host directives once they are created, moving what
 * their constructors created into the context of its host directives: a component removed while it waits for its
 * hydration, never connecting them, disposes it with that context (see `CustomDirective`).
 */
export const DIRECTIVE_STAGE = Symbol('DirectiveStage');
/**
 * Key of the internal method that invokes the `afterRender` hook of a directive, once the element it is applied to has
 * rendered: the component invokes it on its host directives at the end of its render, the template runtime on the
 * directives of a template right after `DIRECTIVE_CONNECT` (see `CustomDirective`).
 */
export const DIRECTIVE_AFTER_RENDER = Symbol('DirectiveAfterRender');
/**
 * Key of the internal method the template runtime invokes to disconnect a directive, when the framework removes its
 * element, destroying it.
 */
export const DIRECTIVE_DISCONNECT = Symbol('DirectiveDisconnect');
/**
 * Key of the internal method that invokes the `onDisconnect` hook of a directive, as the component holding its element
 * is suspended, removed from the document with the DOM APIs (see `CustomDirective`).
 */
export const DIRECTIVE_SUSPEND = Symbol('DirectiveSuspend');
/**
 * Key of the internal method that invokes the `onConnect` hook of a directive, as the component holding its element
 * resumes, inserted again after its suspension (see `CustomDirective`).
 */
export const DIRECTIVE_RESUME = Symbol('DirectiveResume');
/**
 * Key of the function an element registered with `onLeave` holds, called when the runtime is about to remove the element
 * (see `LeaveHandler`): a single read tells whether the element waits before leaving.
 */
export const LEAVE_HANDLER = Symbol('LeaveHandler');
/**
 * Key of the directive that registered the function an element holds under `LEAVE_HANDLER`, `null` when it was
 * registered outside a directive starting: the function goes with the directive once the directive stops (see
 * `forgetLeave`).
 */
export const LEAVE_OWNER = Symbol('LeaveOwner');
/**
 * Key, in the options of `createComponent`, of the function `createFixture` gives to receive the element before it is
 * mounted: read in development alone.
 */
export const BEFORE_MOUNT = Symbol('BeforeMount');
/**
 * Key of the observer of the rows a node holds (see `_observeRows`), told before they change: a single read tells whether
 * there is one.
 */
export const ROWS_OBSERVER = Symbol('RowsObserver');
/**
 * Key of the method of a `CustomElement` initializing the state of its element, called by its constructor and by the one
 * of the classes `customElementOf` creates on the class of a native element, which share its prototype: it tells the
 * element of a component, whatever class it extends.
 */
export const INITIALIZE = Symbol('Initialize');
/**
 * Key of the queries of a `CustomElement`, which it starts each time it is connected, right after the render, and stops
 * each time it is disconnected (see `createQuerySignal`).
 */
export const QUERIES = Symbol('Queries');
/**
 * Key of the method of a `CustomElement` telling whether it is rendered and has started its queries: a query signal
 * created from then on, lazily, starts at once instead of waiting for the next connection.
 */
export const IS_RENDERED = Symbol('IsRendered');
/**
 * Key of what is bound to a `CustomElement` `createComponent` created (see `CreatedComponent`), which its destruction
 * releases.
 */
export const CREATION = Symbol('Creation');
/**
 * Key of the method of a `CustomElement` or of a `CustomDirective` telling whether it is suspended (see
 * `CustomElement.onDisconnect`): what it creates meanwhile waits for it to resume.
 */
export const IS_SUSPENDED = Symbol('IsSuspended');
/**
 * Key of the method of a `CustomElement` telling whether it has not started yet, waiting for its first connection or
 * its hydration: the effects its host directives create meanwhile, through its constructor, start with them.
 */
export const STARTS_LATER = Symbol('StartsLater');
/**
 * Key of the method of a `CustomElement` rendered on the server starting its hydration, once the component rendering it
 * has adopted its element and set its inputs, as inserting the element connects a component rendered in the browser.
 */
export const HYDRATE = Symbol('Hydrate');
/**
 * Key of the method of a `CustomElement` telling whether the element still waits for its first render, so that the
 * events on it are not replayed yet: an element that never hydrates does not wait.
 */
export const WAITS_FOR_HYDRATION = Symbol('WaitsForHydration');

/**
 * Key of the method of a `CustomElement` and of a `CustomDirective` preparing the creation of a component it owns (the
 * `owner` of `createComponent`): it throws once the owner is destroyed and returns the getter of its current context,
 * the parent of the context of the component.
 */
export const OWN_CREATION = Symbol('OwnCreation');

/**
 * The slot of a scope (see `_Context`) holding the scope declaring its block, whose variables it reads.
 *
 * N.B. Deliberate, to save memory: a scope is a plain array of the exact length its layout gives, its slots decided by
 * the compiler, as Angular does with its `LView`, instead of an object with a field per member and two arrays of its
 * own, the variables by name and the nodes, which every scope paid, the rows of a table included. The header holds the
 * slots every scope has, at fixed indices, then come the variables, each at a slot the compiler assigns, then the nodes
 * at the top of the block, then the containers of its blocks (see `_ScopeLayout`). The variables come before the nodes
 * because the compiler knows them all before it generates the body of the block, while it counts the nodes and the
 * blocks as it generates them: the reads of the body need the slots of the variables first. Do not go back to an
 * object, nor to lists searched by name at runtime.
 */
export const PARENT = 0;
/**
 * The slot of a scope holding the node the nodes at the top of its block are inserted into.
 */
export const PARENT_NODE = 1;
/**
 * The slot of a scope holding the component whose template it renders, `this` of its expressions.
 *
 * N.B. Deliberate, to save memory and time: the header holds only what every scope needs at every render (`PARENT`,
 * `PARENT_NODE`, `COMPONENT`, `CLEANUP`, `LAYOUT`), read by every expression and every helper without a lookup. The
 * strategy getting the nodes of a scope differs from creating them only while a hydration runs, so the scopes adopting
 * nodes keep it in a map of the module (see `getNodeStrategy`), and the pass of the refresh running only while it runs,
 * so the scopes it brought up to date are in a set of the module (see `refresh`): two slots fewer for every scope, a
 * row of a table included. Do not add them back to the header, nor move a slot read at every render out of it.
 */
export const COMPONENT = 2;
/**
 * The slot of a scope holding what it runs or disposes when it is cleared that the compiler does not know: the
 * listeners, the directives, the components created by code, the scopes held outside of the containers, and the
 * bindings the runtime renders in a scope of its own (see `Binding`). The bindings of a compiled template are not here:
 * their scope keeps them in slots of its own (see `BindingSite`).
 *
 * N.B. Deliberate, to save memory: the cleanup functions and the bindings of the runtime share one slot, the item itself
 * while there is one, an array from the second, `null` while there is none, instead of two lists, which cost an array per
 * scope as soon as it has both a listener and a binding. Do not split them again, nor make an array of a single item.
 */
export const CLEANUP = 3;
/**
 * The slot of a scope holding its layout (see `_ScopeLayout`), shared by every instance of its block: where its nodes,
 * its bindings and its containers start, and the names of its variables for the errors.
 *
 * N.B. Deliberate: the one slot telling where the nodes start, since the variables before them vary from a block to
 * another, and the runtime clears and moves the nodes of scopes whose block it does not know. Do not encode it in
 * another slot: a slot holding a small integer (a smi) or a reference costs nothing more, an encoded value would cost
 * a decoding at every read.
 */
export const LAYOUT = 4;
/**
 * The number of slots of the header of a scope: the slot of its first variable. The compiler writes the same number
 * (`SCOPE_HEADER` of `@xaendar/compiler`): change both together.
 */
export const HEADER = 5;
/**
 * The number of slots of a container (see `_ScopeLayout`): the one holding what the block shows ({@link CONTENT}), the
 * one holding its state ({@link BRANCH}, {@link KEYS}), and the one telling where it renders ({@link POSITION}). The
 * compiler writes the same number (`CONTAINER_SLOTS` of `@xaendar/compiler`): change both together.
 *
 * N.B. Deliberate, to save memory: the state of a block lives in a few slots of the scope holding it, the same number
 * for every block, so that the runtime finds the containers without a list, instead of an object per block (where it
 * renders, the scope holding it, its configuration, its branch, whether it ran) and one more for its anchor, which a
 * large table paid for every `@if` and `@switch` of every cell. The blocks rendered rarely (`@defer`, `@try`,
 * `@hydrate`, `@client`, the element structural directives are applied to) leave the other two slots empty. Do not
 * give a block an object of its own again.
 */
export const CONTAINER_SLOTS = 3;
/**
 * The slot of a container, from its first one, holding what the block shows: the scope of its content, `null`, the
 * rows of a `@for`, the branch of an `@if`, of a `@switch` or of an `@await` rendered inline (see `InlineBranch`).
 */
export const CONTENT = 0;
/**
 * The slot of the container of an `@if`, of a `@switch` or of an `@await` holding the index of the branch rendered:
 * `null` when it renders none, `-1` before its first run, which adopts the nodes of the server. An `@await` keeps the
 * index of a branch it does not declare, which renders nothing.
 */
export const BRANCH = 1;
/**
 * The slot of the container of a `@for` holding the keys of its rows, in their order, an array of their exact number:
 * the slot of {@link BRANCH}, which tells the two apart.
 */
export const KEYS = 1;
/**
 * The slot of a container telling where the block renders: its anchor, which the content is inserted before, or, for
 * the last block of its parent, which has none, the parent itself, which the content is appended to. A `@render`, which
 * has no anchor, holds the node its instance goes before, of any kind, and, once it rendered the instance of a template
 * called by name, rendered once, the slot of the node of its scope following the instance (see `visitRowNodes`).
 */
export const POSITION = 2;
/**
 * Key of the brand marking the options `Property.required` passes to the decorator it creates, which tells them apart
 * from a default value (see `Property`).
 */
export const PROPERTY_DECORATOR_OPTIONS_WITH_REQUIRED_BRAND = Symbol('PropertyDecoratorOptionsWithRequiredBrand');
/**
 * The attribute of the element of a component rendered on the server by `renderToString`, holding the inputs it was
 * rendered with (see `_stringifyState`): the browser sets them again before the component renders, since no template
 * sets the inputs of the root of a page (see `CustomElement`).
 */
export const _SERVER_INPUTS_ATTRIBUTE = 'data-xd-inputs';
/**
 * The attribute of the `<script type="application/json">` holding the transfer state of a page rendered on the server
 * (see `_stringifyState`), which `getTransferState` reads in the browser.
 */
export const _TRANSFER_STATE_ATTRIBUTE = 'data-xd-state';

/**
 * The key of the transfer state under which the server writes the resources holding a `key` (see `resource`), each
 * by its key: the browser starts them from the value the server rendered with, without calling their loader.
 */
export const _RESOURCE_STATE_KEY = 'xaendar.resource';
/**
 * The attribute of the `<template>` of a part of a streamed page (see `renderToStream` of `@xaendar/ssr`): the number of
 * the part, `:` and the index of the branch of the `@await` it holds, `3:0`. The `@await` waiting for it names it in its
 * marker, `<!--xd-a:1:3-->`.
 */
export const _STREAM_PART_ATTRIBUTE = 'data-xd-part';
/**
 * The event the script of each part of a streamed page dispatches on the document once the part is there, its detail
 * what it changed (see `_StreamSwap`).
 */
export const _STREAM_EVENT = 'xaendar.part';
/**
 * The attribute of the element of a component rendered on the server, holding the trigger its `@WebComponent` declares
 * (`idle`, `visible` or `interaction`): the browser hydrates the element once the trigger fires, and `never`, which
 * leaves it as the HTML of the server.
 */
export const _HYDRATE_ATTRIBUTE = 'data-xd-hydrate';
/**
 * The attribute of the element of a component rendering only in the browser, written by the server in place of its shadow
 * root: the element waits to be rendered as one rendered on the server waits to be hydrated, so that the template holding
 * it sets its inputs first.
 */
export const _CLIENT_ATTRIBUTE = 'data-xd-client';
/**
 * The attribute of the element of a component a directive created with `createComponent` while the server rendered the
 * element it is applied to: no template renders it, so the `createComponent` of the browser looks for it in its target and
 * adopts the element in place of creating one (see `claimCreated`).
 */
export const _CREATED_ATTRIBUTE = 'data-xd-created';
/**
 * The attribute of an element rendered on the server listening to `submit` in its template: the event contract prevents
 * the submission of a form it holds, which would leave the page before the hydration. The other forms are not known to
 * need the runtime, so the browser submits them.
 */
export const _SUBMIT_ATTRIBUTE = 'data-xd-submit';
/**
 * The attribute moving the inline style of an element rendered on the server into a `<style>`, which a
 * `Content-Security-Policy` allows by its nonce, while it blocks the `style` attributes of the HTML. The `<style>` of a
 * tree, the first children of a declarative shadow root after the stylesheet of the component, or the element before
 * the root of a page, holds it without value, and holds one rule per element; an element holds it with the index of its
 * rule. The browser moves the declarations of the rule into the inline style of the element when it adopts it.
 */
export const _SERVER_STYLE_ATTRIBUTE = 'data-xd-style';
/**
 * The attribute of an element the server created in a scope (see `createScope`), holding the name of the scope: the
 * declarative shadow root holding it has no registry (`shadowrootcustomelementregistry`), so that the parser upgrades
 * none of its elements with the class of the global registry, and the browser gives each element its registry before
 * the hydration adopts it (see `claimShadowRoot`), removing the attribute.
 */
export const _SCOPE_ATTRIBUTE = 'data-xd-scope';
/**
 * The key of the property of `window` holding the event contract, the script `renderToString` writes into the page (see
 * `_EventContract`). It is a symbol of the global registry, which no other property can clash with: the script, whose
 * text reads nothing outside of it, gets the same symbol from `Symbol.for` and its description.
 */
export const _EVENT_CONTRACT_KEY: unique symbol = Symbol.for('xaendar.eventContract');
/**
 * The key of the property of `globalThis` counting the removals of nodes a library independent of core runs as the
 * framework does (see `isFrameworkRemoval`): above 0, a component disconnected meanwhile is destroyed instead of
 * suspended. The library adds 1 before removing the node and takes it back once removed (`@xaendar/router` does, for
 * the page its outlet replaces), getting the same symbol from `Symbol.for`, without importing core.
 */
export const _EXTERNAL_REMOVALS_KEY: unique symbol = Symbol.for('xaendar.removals');
/**
 * The key of the method of a component starting the hydration of its element rendered on the server in the light DOM of
 * an element of a library independent of core, which no template of a component adopts: written without
 * `data-xd-inputs`, the element waits for that element to call it once it holds it for good (`<xd-router-outlet>` of
 * `@xaendar/router`, once the router started), as it waits for the component adopting it. The library gets the same
 * symbol from `Symbol.for`, without importing core.
 *
 * N.B. A key of the global symbol registry, which `@xaendar/router` reads: never change it.
 */
export const _HYDRATE_KEY: unique symbol = Symbol.for('xaendar.hydrate');
/**
 * The key of the method of a component destroying it while it is suspended, taken out of the document with the DOM APIs:
 * nothing disconnects it a second time, so who keeps it aside calls it once it forgets it (`withKeepAlive()` of
 * `@xaendar/router` and the wrappers of a library for Angular and Vue, getting the same symbol from `Symbol.for`, without
 * importing core). Called while the component is still in the document, for its exit animation, it is destroyed by its
 * removal.
 *
 * N.B. A key of the global symbol registry, which `@xaendar/router` and the wrappers read: never change it.
 */
export const _DISCARD_KEY: unique symbol = Symbol.for('xaendar.discard');
/**
 * The key marking an event replayed once the content it was recorded on is hydrated (see `replayEvents`): dispatched
 * with its default action prevented, since the browser performed the one of the event recorded, it tells a listener
 * that the prevention is the replay's, not another listener's. `@@routerLink` of `@xaendar/router-directives` reads it,
 * following the element that is no link a click recorded before its hydration was meant for.
 */
export const _REPLAYED_KEY: unique symbol = Symbol.for('xaendar.replayed');
/**
 * The events recorded on content rendered on the server waiting for its hydration, whether it has a listener for them or
 * not: they are what fires the `interaction` trigger, which a block without listeners needs too.
 */
export const _RECORDED_EVENTS: readonly string[] = ['click', 'dblclick', 'input', 'change', 'submit', 'keydown', 'keyup', 'focusin', 'focusout'];
/**
 * The text of the comments the server writes around the dynamic parts of the HTML, which the browser adopts the nodes
 * of: each block is opened by `<!--marker-->` (`<!--marker:detail-->` with its detail) and closed by `<!--/marker-->`,
 * where the browser places the anchor of the block. `@xaendar/ssr-compiler`, which depends on no runtime, writes the
 * same ones into the code it generates.
 */
export const _SSR_MARKERS = {
  /**
   * Written before each interpolation, and between two texts following each other, which the parser would join into one
   * text node: `<!---->`.
   */
  text: '',
  /**
   * An `@if`, its detail the index of the branch rendered, none when no branch is: `<!--xd-if:0-->…<!--/xd-if-->`.
   */
  if: 'xd-if',
  /**
   * A `@switch`, its detail the index of the block rendered, `@case` or `@default` in the order they are declared,
   * none when no block is: `<!--xd-switch:1-->…<!--/xd-switch-->`.
   */
  switch: 'xd-switch',
  /**
   * A `@for`, opening its items: `<!--xd-for-->…<!--/xd-for-->`.
   */
  for: 'xd-for',
  /**
   * An item of a `@for`, before its nodes, its detail the key its `track` gives: `n` and the number, or `s` and the
   * string, encoded as a URI component, e.g. `<!--xd-item:n42-->`.
   */
  item: 'xd-item',
  /**
   * An element structural directives are applied to, its detail `1` when it is rendered, `0` otherwise:
   * `<!--xd-s:1--><p>…</p><!--/xd-s-->`.
   */
  structural: 'xd-s',
  /**
   * The content of a `@hydrate`, which the browser adopts once a trigger fires: `<!--xd-h-->…<!--/xd-h-->`.
   */
  hydrate: 'xd-h',
  /**
   * A `@client`, holding its `@placeholder`, if any, which the browser replaces with the content of the block:
   * `<!--xd-c-->…<!--/xd-c-->`.
   */
  client: 'xd-c',
  /**
   * A `@try`, its detail `0` when the server rendered its content, `1` when it rendered its `@catch`:
   * `<!--xd-t:0-->…<!--/xd-t-->`.
   */
  try: 'xd-t',
  /**
   * A `@defer`, holding its `@placeholder`, if any, which the browser adopts and replaces with the content of the block
   * once a trigger fires: `<!--xd-d-->…<!--/xd-d-->`.
   */
  defer: 'xd-d',
  /**
   * An `@await`, its detail the branch rendered: `0` the content, `1` the `@loading`, `2` the `@error`, written even when
   * the block declares no such branch and renders nothing, none when no branch is selected:
   * `<!--xd-a:0-->…<!--/xd-a-->`. A `@loading` a later part of a streamed page replaces holds the number of the part too:
   * `<!--xd-a:1:3-->`.
   */
  await: 'xd-a',
  /**
   * A `@render` calling an expression, holding the instance of the template it gives, if any:
   * `<!--xd-r-->…<!--/xd-r-->`.
   */
  render: 'xd-r'
} as const;

/**
 * The most renders of an `@if`, a `@switch`, an `@await` or a `@for` in one run of its effect: past them, what it renders
 * keeps changing what it reads (its conditions, its resources, its items), and the block throws instead of rendering
 * forever.
 */
export const MAX_BLOCK_RENDERS = 16;
