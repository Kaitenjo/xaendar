import { membersOf } from '@xaendar/internals/dom';
import type { _Effect as Effect } from '@xaendar/reactivity';
import { _effectsQueued, _runBinding } from '@xaendar/reactivity';
import { CLEANUP, COMPONENT, CONTAINER_SLOTS, CONTENT, HEADER, KEYS, LAYOUT, PARENT, PARENT_NODE, POSITION } from '../../costants';
import type { CustomElement } from '../../models/custom-element/custom-element';
import type { BindingSite } from '../../types/binding-site.type';
import type { Binding } from '../../types/binding.type';
import type { Cleanup } from '../../types/cleanup.type';
import type { Container } from '../../types/container.type';
import type { _Context } from '../../types/context.type';
import type { _DeclarationKind } from '../../types/declaration-kind.type';
import type { Branch } from '../../types/if/branch.type';
import type { InlineBranch } from '../../types/inline-branch.type';
import type { LeavingHooks } from '../../types/leaving-hooks.type';
import type { NodeStrategy } from '../../types/node-strategy.type';
import type { RenderFunction } from '../../types/render-function.type';
import type { _ScopeLayout } from '../../types/scope-layout.type';
import type { Unlistener } from '../../types/unlistener.type';
import { CREATE_NODES } from '../create-nodes/create-nodes.util';
import { DEV_MODE } from '../dev-mode/dev-mode.util';
import { _removeNode } from '../node-removal/node-removal.util';
import { reportError } from '../report-error/report-error.util';
import { captureContext, isInTryScope } from '../try-scope/try-scope.util';

/**
 * The value of a variable declared before it is initialized (see {@link _declare}), by what declares it.
 */
const UNINITIALIZED: Readonly<Record<_DeclarationKind, symbol>> = {
  element: Symbol('uninitialized element'),
  let: Symbol('uninitialized @let')
};

/**
 * The layout of the scopes the runtime creates holding neither variables nor nodes: the staging scopes of the
 * components and of the directives, the holder of a `@try`, the branches of the conditional bindings.
 */
export const EMPTY_LAYOUT: _ScopeLayout = /* @__PURE__ */ Object.freeze({ size: HEADER, nodes: HEADER });

/**
 * The layout of the scopes the runtime creates holding a single element: the one of a component `createComponent`
 * creates, the one of an element structural directives are applied to.
 */
export const ELEMENT_LAYOUT: _ScopeLayout = /* @__PURE__ */ Object.freeze({ size: HEADER + 1, nodes: HEADER });

/**
 * The layout of the scope of an element structural directives are applied to: the element, then the container of the
 * scope its content creates, when it declares names or renders blocks (see `renderElementChildren`).
 */
export const STRUCTURAL_LAYOUT: _ScopeLayout = /* @__PURE__ */ Object.freeze({ size: HEADER + 1 + CONTAINER_SLOTS, nodes: HEADER, containers: HEADER + 1 });

/**
 * The identifiers of the variables changed in the refresh running (see {@link refresh}), the ones of the scopes
 * enclosing the scope being refreshed included: `null` while none runs.
 *
 * N.B. Deliberate, to save memory: refreshing is synchronous, so the identifiers travel through a variable of the module
 * instead of an argument of every scope visited, and the scope keeps no list of its own.
 */
let changedIds: readonly number[] | null = null;

/**
 * Whether the scopes of a component are resuming (see {@link resumeScope}): the effects not resumed yet are in no queue,
 * though a signal they read may have changed while they were suspended.
 */
let resuming = false;

/**
 * The scopes the refresh running refreshed, and the ones it created, which render with the values already changed: none
 * is refreshed twice. Emptied once the outermost refresh is done, replaced while a component resumes (see
 * {@link resumeScope}).
 *
 * N.B. Deliberate, to save memory: a set of the module, alive only while a refresh runs, instead of a slot of every scope
 * holding the number of the last refresh, which every scope paid, the rows of a table included, though only a refresh
 * reads it. Do not give the scopes a slot for it again.
 */
let refreshedScopes = new Set<_Context>();

/**
 * The strategies getting the nodes of the scopes adopting the nodes of the server (see {@link getNodeStrategy}): a scope
 * creating its nodes, nearly every scope and every scope once the hydration ends, has none.
 *
 * N.B. Deliberate, to save memory: a strategy other than creating the nodes lives only while a hydration runs, so it is
 * kept by a map of the module, weak, so that a scope dropped meanwhile is not kept alive, instead of a slot of every
 * scope, which every scope paid for the whole life of the page. Do not give the scopes a slot for it again.
 */
const strategies = new WeakMap<_Context, NodeStrategy>();

/**
 * The number of scopes {@link strategies} holds a strategy for, as far as it was told: `0` once every hydration has
 * ended, so that a scope gets its strategy without a lookup. A scope dropped without being cleared keeps it above `0`,
 * which costs a lookup, never a wrong strategy.
 */
let strategyCount = 0;

/**
 * The instances of the templates of a scope that other scopes render (see {@link holdInstance}).
 */
type HeldInstances = {
  /**
   * The instances a refresh of the scope reaches: not the suspended ones, which nothing of the scope may hold.
   */
  readonly instances: _Context[];
  /**
   * The variables changed since the first instance was suspended, each one with the number of the refresh that changed
   * it last, so that an instance resuming catches up with them: `null` until one is suspended. At most one entry per
   * variable of the template, however many instances are never resumed.
   */
  changes: Map<number, number> | null;
  /**
   * The number of refreshes in {@link changes}.
   */
  refreshes: number;
};

/**
 * The instances of templates rendered outside of the scope declaring them (a content template, a `TemplateRef` input
 * another component renders), by that scope: a refresh of the scope reaches them, as it reaches the instances rendered
 * inside it through its containers (see {@link holdInstance}).
 *
 * N.B. Deliberate, to save memory: a map of the module, weak, holding only the scopes declaring such an instance,
 * instead of a slot of every scope. Do not give the scopes a slot for it.
 */
const heldInstances = new WeakMap<_Context, HeldInstances>();

/**
 * The number of instances {@link heldInstances} counts, the suspended ones included: `0` while no template is rendered
 * outside of the scope declaring it, so that a refresh visits a scope without a lookup. An instance whose declaring
 * scope is dropped before it, or one suspended and never resumed, keeps it above `0`, which costs a lookup, never a
 * wrong refresh.
 */
let heldCount = 0;

/**
 * The scope a branch is being rendered inline into (see {@link renderInline}), `null` while none is: the nodes, the
 * bindings and the cleanups rendered into it go to the slots of the branch, and its nodes are got with the strategy of
 * the branch.
 *
 * N.B. Deliberate, to save memory: rendering is synchronous, so the branch being rendered travels through three
 * variables of the module, checked against the scope every helper receives, instead of an argument every helper and
 * every function of the template would take, or a scope of its own for the branch. A component rendered by the branch
 * renders into scopes of its own, which are never this one. Do not pass the branch down the calls.
 */
let inlineScope: _Context | null = null;

/**
 * The branch being rendered inline into {@link inlineScope}.
 */
let inlineBranch: InlineBranch | null = null;

/**
 * The strategy getting the nodes of the branch being rendered inline into {@link inlineScope}.
 */
let inlineStrategy: NodeStrategy = CREATE_NODES;

/**
 * The number of items up to which a list lives in an array of their exact number (see {@link appendExact}): past it the
 * array grows by itself, since copying it for each item added would take a time growing with the square of their number,
 * as for a scope the code of the application gives thousands of components to.
 */
const EXACT_ITEMS = 16;

/**
 * The slots whose cleanups are being visited (see {@link forEachCleanup}), as pairs of a scope and a slot, the innermost
 * last: a cleanup removed from one of them meanwhile leaves a hole (`null`) in its place, so that the visit moving
 * through the array neither passes over the next one nor visits it twice (see {@link removeCleanup}).
 */
const visitedSlots = /* @__PURE__ */ new Array<_Context | number>();

/**
 * The slots holes were left in while visited (see {@link visitedSlots}), as pairs, compacted once no slot is visited
 * anymore; `null` while there is none.
 */
let holedSlots: Array<_Context | number> | null = null;

/**
 * What lets the nodes registered with `onLeave` wait before leaving the DOM, `null` until the first one is registered
 * (see {@link installLeaving}): until then clearing a scope costs one more comparison.
 */
let leaving: LeavingHooks | null = null;

/**
 * What takes the node standing for one a directive placed elsewhere in the DOM, `null` until the first one is placed
 * (see {@link installPlacedNodes}).
 */
let takePlacedNode: ((node: Element) => Element | null) | null = null;

/**
 * The component whose render function runs now, `undefined` outside of them (see {@link renderComponent}).
 */
let renderingComponent: object | undefined;

/**
 * The root scope the render function running now created, `null` until it creates it (see {@link renderComponent}).
 */
let renderedRoot: _Context | null = null;

/**
 * The scope the render of a block running now created first, its own: `null` until it creates it, `undefined` while no
 * render of a block waits for it (see {@link startBlockRender}).
 */
let blockScope: _Context | null | undefined;

/**
 * Installs what lets the nodes registered with `onLeave` wait before leaving the DOM: the first one registered does (see
 * `markLeavingScope`), so that an application registering none bundles none of it. Do not import `utils/leaving` here.
 *
 * @param hooks - The functions of `utils/leaving`.
 */
export function installLeaving(hooks: LeavingHooks): void {
  leaving = hooks;
}

/**
 * Installs what takes the node standing for one a directive placed elsewhere in the DOM, so that clearing the scope the
 * node is at the top of removes what stands for it: the first node placed does (see `_placeNode`), so that an
 * application placing none bundles none of it. Do not import `utils/placed-nodes` here.
 *
 * @param take - Takes the node standing for another one, `null` for a node that is not placed.
 */
export function installPlacedNodes(take: (node: Element) => Element | null): void {
  takePlacedNode = take;
}

/**
 * Creates the scope of an instance of a block: an array of the exact length of its layout, holding its header, then
 * the slots of its variables and of its nodes, empty until the block fills them. Created in the first render of the
 * content of a `@try`, it is collected by the `@try`, which clears it when the content throws (see `_try`).
 *
 * @param parent - The scope declaring the block, whose variables it reads: `null` for the root of a render and for the
 *   scopes outside of any template.
 * @param layout - The layout of the scopes of the block, a constant of its module.
 * @param nodeStrategy - How the nodes of the scope are got. Defaults to the strategy of the parent, or to creating them
 *   without a parent.
 * @param component - The component whose template the scope renders. Defaults to the one of the parent: only the root of
 *   a render passes it.
 * @returns The scope.
 */
export function _scope(parent: _Context | null, layout: _ScopeLayout, nodeStrategy?: NodeStrategy, component?: unknown): _Context {
  const scope = new Array(layout.size) as _Context;
  scope[PARENT] = parent;
  scope[PARENT_NODE] = null;
  scope[COMPONENT] = component === undefined ? parent?.[COMPONENT] : component;
  scope[CLEANUP] = null;
  scope[LAYOUT] = layout;
  // A strategy other than creating the nodes is the one of a hydration, inherited by the scopes created while it runs
  const strategy = nodeStrategy ?? (strategyCount && parent ? strategies.get(parent) : undefined);
  if (strategy) {
    setStrategy(scope, strategy);
  }

  // Created by a refresh running, the scope renders with the values already changed
  if (changedIds) {
    refreshedScopes.add(scope);
  }

  // The root of the render running, its first scope: held until the render ends, so that a render throwing disposes it
  if (!parent && !renderedRoot && component === renderingComponent && component !== undefined) {
    renderedRoot = scope;
  }

  // The scope of the block rendering, its first one: held until the render ends, so that a render throwing clears it
  if (blockScope === null) {
    blockScope = scope;
  }

  captureContext(scope);
  return scope;
}

/**
 * Runs the render function of a component. The root scope the render creates is returned only once the render has
 * ended: when the render throws halfway, it is cleared, leaving the DOM as it is, so that the effects, the listeners and
 * the components it holds so far stop, instead of being referenced by nothing and live for good. The scopes of the
 * blocks the render was rendering, not registered in their containers yet, are not reached (see `_try`, which collects
 * them).
 *
 * N.B. Deliberate, to save memory: the root is the first scope without parent created for the component, kept in a
 * variable of the module for the time of the render, the outer render's restored once it ends; no list of the scopes
 * created, which every render would fill. Do not collect them.
 *
 * @param component - The component.
 * @param render - Its render function.
 * @param nodeStrategy - The strategy getting the nodes of the render.
 * @returns The root scope of the render.
 * @throws The error of the render, once its root scope is cleared.
 */
export function renderComponent(component: CustomElement, render: RenderFunction, nodeStrategy: NodeStrategy): _Context {
  const outerComponent = renderingComponent;
  const outerRoot = renderedRoot;
  renderingComponent = component;
  renderedRoot = null;
  try {
    return render.call(component, nodeStrategy);
  } catch (error) {
    if (renderedRoot) {
      clear(renderedRoot, false);
    }

    throw error;
  } finally {
    renderingComponent = outerComponent;
    renderedRoot = outerRoot;
  }
}

/**
 * Starts the render of a block whose scope its container receives only once the render returns it, as an instance of a
 * template: the first scope the render creates, its own (the function rendering a block creates it first), is held
 * until {@link endBlockRender}, which clears it when the render throws halfway, removing its nodes (see
 * {@link clearAbandoned}) and stopping its effects, its listeners and the components it holds so far, instead of leaving
 * them in the DOM and alive for good, referenced by nothing. The scopes of the blocks inside it not registered in their containers yet are not reached.
 *
 * N.B. Deliberate, to save memory: the scope is kept in a variable of the module for the time of the render, the one of
 * the render holding it restored at its end, instead of a list of the scopes created or a closure per render. Do not
 * collect them.
 *
 * @returns What {@link endBlockRender} restores once the render ends: the state of the render of the block holding it.
 */
export function startBlockRender(): _Context | null | undefined {
  const outer = blockScope;
  blockScope = null;
  return outer;
}

/**
 * Ends the render of a block started by {@link startBlockRender}: when it threw, the scope it created, if any, is
 * cleared (see {@link clearAbandoned}).
 *
 * @param outer - What {@link startBlockRender} returned.
 * @param failed - Whether the render threw.
 */
export function endBlockRender(outer: _Context | null | undefined, failed: boolean): void {
  const scope = blockScope;
  blockScope = outer;
  if (failed && scope) {
    clearAbandoned(scope);
  }
}

/**
 * Renders a block whose container receives its scope once rendered, holding the scope meanwhile (see
 * {@link startBlockRender}): one whose render throws halfway is cleared.
 *
 * @template Scope - The scope of the block, `undefined` for a render creating none.
 * @param block - Renders the block.
 * @param parentNode - The node the block is rendered into.
 * @param context - The scope holding the block.
 * @param anchor - The node the block is rendered before, `null` to append it.
 * @param nodeStrategy - The strategy the block gets its nodes with.
 * @param value - What the block receives besides: the error, for a `@catch`.
 * @returns The scope of the block.
 * @throws The error of the render of the block.
 */
export function renderBlock<ParentNode, Anchor, Strategy, Value, Scope extends _Context | undefined>(block: (parentNode: ParentNode, context: _Context, anchor: Anchor, nodeStrategy: Strategy, value: Value) => Scope, parentNode: ParentNode, context: _Context, anchor: Anchor, nodeStrategy: Strategy, value: Value): Scope {
  const outer = startBlockRender();
  let failed = true;
  try {
    const scope = block(parentNode, context, anchor, nodeStrategy, value);
    failed = false;
    return scope;
  } finally {
    endBlockRender(outer, failed);
  }
}

/**
 * Clears a scope a block rendered before its render threw, which its container does not hold: its nodes are removed,
 * unless it adopted the ones of the server, since a hydration throwing leaves the DOM as it is (see
 * {@link renderComponent}). In the first render of the content of a `@try`, which clears every scope created meanwhile,
 * the nodes the server rendered included, the scope is left to it: cleared before, it would no longer know its nodes.
 *
 * @param scope - The scope.
 */
export function clearAbandoned(scope: _Context): void {
  if (!isInTryScope()) {
    clear(scope, getNodeStrategy(scope) === CREATE_NODES);
  }
}

/**
 * Ends what a block rendered later than the scope holding it, when the scope was cleared meanwhile, as by a component of
 * the content destroying the one holding the block: what was written into the scope since, the content of the block and
 * the bindings after the one clearing it, is cleared too, or it would stay subscribed for good.
 *
 * @param scope - The scope holding the block, its content written into its container already.
 * @param container - The first slot of the container of the block, whose position a clearing empties.
 * @returns `true` when the scope was cleared: the block has nothing more to render.
 */
export function clearedMeanwhile(scope: _Context, container: number): boolean {
  if (scope[container + POSITION] !== undefined) {
    return false;
  }

  clear(scope, false);
  return true;
}

/**
 * Reads a variable of the template: the one the scope `depth` scopes up the chain of the declaring scopes holds in
 * `slot`, both computed by the compiler.
 *
 * @param scope - The scope the expression reading the variable is evaluated in.
 * @param depth - How many scopes up the variable is declared, `0` for the scope itself.
 * @param slot - The slot of the variable in the scope declaring it.
 * @returns The value of the variable.
 * @throws A `ReferenceError` when the variable is not initialized yet (see {@link _declare}).
 */
export function _read(scope: _Context, depth: number, slot: number): unknown {
  const owner = ancestorOf(scope, depth);
  const value = owner[slot];
  if (value === UNINITIALIZED.element || value === UNINITIALIZED.let) {
    throwUninitialized(owner, slot, value);
  }

  return value;
}

/**
 * Initializes a variable declared in a scope of the chain (see {@link _declare}), as an assignment does: the element ref
 * of an element rendered in the scope of the children of another element, or of the element a structural directive is
 * applied to, a `@let` whose value is a literal.
 *
 * @param scope - The scope the variable is written from.
 * @param depth - How many scopes up the variable is declared, `0` for the scope itself.
 * @param slot - The slot of the variable in the scope declaring it.
 * @param value - The value of the variable.
 */
export function _set(scope: _Context, depth: number, slot: number, value: unknown): void {
  ancestorOf(scope, depth)[slot] = value;
}

/**
 * Declares a variable of a scope without initializing it: an element ref, whose element is rendered after the scope is
 * created, or a `@let`. Until it is initialized (see {@link _set}, {@link update}), reading it throws, as reading a `let`
 * before its declaration does.
 *
 * @param scope - The scope declaring the variable.
 * @param slot - The slot of the variable.
 * @param kind - What declares the variable. Defaults to an element ref.
 */
export function _declare(scope: _Context, slot: number, kind: _DeclarationKind = 'element'): void {
  scope[slot] = UNINITIALIZED[kind];
}

/**
 * Sets the value of a variable a scope declares, telling whether it changed: the item of a `@for` reused for another
 * item, a `@let` computing another value, a parameter of a template rendered with another argument. Values are compared
 * as `Object.is` does. A variable declared without a value (see {@link _declare}) is initialized, which is no change.
 *
 * @param scope - The scope declaring the variable.
 * @param slot - The slot of the variable.
 * @param value - The new value.
 * @returns `true` when the variable held another value.
 */
export function update(scope: _Context, slot: number, value: unknown): boolean {
  const previous = scope[slot];
  scope[slot] = value;
  return previous !== UNINITIALIZED.let && previous !== UNINITIALIZED.element && !Object.is(previous, value);
}

/**
 * Tells a scope that a variable it declares changed outside of a refresh, as a `@let` reading a signal does, or during
 * the one visiting it, as a `@let` reading another variable does: in the first case the scope is refreshed, in the
 * second one the refresh running carries the identifier on, to the bindings rendered after the `@let` and to the scopes
 * inside this one.
 *
 * @param scope - The scope declaring the variable.
 * @param id - The identifier of the variable, unique in its template.
 */
export function propagate(scope: _Context, id: number): void {
  changedIds ? changedIds = changedIds.concat(id) : refresh(scope, [id]);
}

/**
 * Tells whether a new value of a `@let` refreshes the scope at once (see {@link propagate}): not its first one, which
 * nothing read yet, nor one computed in a refresh, which goes on with its identifier.
 *
 * @param scope - The scope declaring the `@let`.
 * @param slot - The slot of the `@let`.
 * @returns `true` when it does.
 */
export function refreshesAtOnce(scope: _Context, slot: number): boolean {
  return !changedIds && scope[slot] !== UNINITIALIZED.let;
}

/**
 * Updates a scope after some of its variables changed, as Angular checks a view: the item and the implicit variables of
 * the row of a `@for` reused for another item or at another index, the parameters of an instance of a template, a
 * `@let`. The variables are values, so nothing is notified of the change: the scope runs again, in the order they were
 * rendered, its bindings reading one of them, which apply the value only when it differs, then the scopes inside it,
 * which may read them too. A block run again keeps reacting as it does to a signal: an `@if` renders another branch, a
 * `@for` reconciles its rows.
 *
 * Each binding run again decides again whether it is an effect, as on its first run: it reads the signals its new
 * values lead it to (see `_runBinding`). A binding reading only signals is left alone, as the bindings reading no
 * variable that changed are.
 *
 * A refresh run inside another one, as the one of a row of a `@for` reconciled by the refresh of the row holding it,
 * carries the identifiers of the outer one too, and a scope is never refreshed twice by the same one: the ones it
 * created already render with the new values. An error thrown by a binding is reported as the one of an effect, in a
 * microtask of its own, and the others run anyway.
 *
 * @param scope - The scope declaring the variables.
 * @param ids - The identifiers of the variables changed, unique in their template.
 */
export function refresh(scope: _Context, ids: readonly number[]): void {
  const outerIds = changedIds;
  changedIds = outerIds ? outerIds.concat(ids) : ids;
  try {
    refreshScope(scope);
  } finally {
    changedIds = outerIds;
    // The outermost refresh is done: the next one refreshes every scope again
    if (!outerIds) {
      refreshedScopes.clear();
    }
  }
}

/**
 * Lets the scope declaring a template refresh an instance of it another scope renders and owns, outside of the
 * containers of the first one: a content template, or a `TemplateRef` input, rendered by another component. Its
 * bindings read the variables of the declaring scope (the item of a `@for`, a `@let`), so a refresh of that scope must
 * reach them. The instance unregisters itself when it is cleared, and while the component rendering it is suspended (see
 * {@link HeldInstance}).
 *
 * @param owner - The scope declaring the template, the parent of the instance.
 * @param instance - The instance.
 */
export function holdInstance(owner: _Context, instance: _Context): void {
  const held = heldInstances.get(owner);
  held ? held.instances.push(instance) : heldInstances.set(owner, { instances: [instance], changes: null, refreshes: 0 });
  heldCount++;
  addCleanup(instance, new HeldInstance(owner, instance));
}

/**
 * Returns the slot of the container of a block in the scope rendering it (see `_ScopeLayout`).
 *
 * @param scope - The scope rendering the block.
 * @param container - The index of the container among the containers of the scope, as the compiler gives it to the
 *   block. Defaults to the first one.
 * @returns The slot.
 */
export function containerSlot(scope: _Context, container = 0): number {
  return scope[LAYOUT].containers! + CONTAINER_SLOTS * container;
}

/**
 * Returns the node a block renders into, from the slot of its container telling where it renders (see `POSITION`).
 *
 * @param position - The anchor of the block, or the node it renders into, for the last block of its parent.
 * @returns The node.
 */
export function blockParent(position: Node): Node {
  return position.nodeType === Node.COMMENT_NODE ? position.parentNode! : position;
}

/**
 * Returns the node the content of a block is inserted before, from the slot of its container telling where it renders
 * (see `POSITION`).
 *
 * @param position - The anchor of the block, or the node it renders into, for the last block of its parent.
 * @returns The anchor, `null` for the last block of its parent, whose content is appended to it.
 */
export function blockAnchor(position: Node): Comment | null {
  return position.nodeType === Node.COMMENT_NODE ? position as Comment : null;
}

/**
 * Renders a branch of an `@if`, of a `@switch` or of an `@await` inline into the scope holding the block (see
 * `InlineBranch`): while it renders, the nodes at its top, its bindings and its cleanups go to the slots of the branch,
 * and its nodes are got with the given strategy.
 *
 * @param scope - The scope holding the block.
 * @param branch - The branch.
 * @param parentNode - The node the block renders into.
 * @param anchor - The node the branch is inserted before, `null` to append it.
 * @param nodeStrategy - The strategy getting the nodes of the branch.
 * @throws The error of the render of the branch.
 */
export function renderInline(scope: _Context, branch: Branch & InlineBranch, parentNode: HTMLElement, anchor: Node | null, nodeStrategy: NodeStrategy): void {
  const previousScope = inlineScope;
  const previousBranch = inlineBranch;
  const previousStrategy = inlineStrategy;
  inlineScope = scope;
  inlineBranch = branch;
  inlineStrategy = nodeStrategy;
  try {
    branch.block(parentNode, scope, anchor, nodeStrategy);
  } finally {
    inlineScope = previousScope;
    inlineBranch = previousBranch;
    inlineStrategy = previousStrategy;
  }
}

/**
 * Returns the slot the slots of the bindings rendered into a scope are counted from (see `BindingSite`): the first slot
 * of the bindings of its layout, or the first slot of the branch being rendered inline into it.
 *
 * @param scope - The scope.
 * @returns The slot.
 */
export function bindingsBase(scope: _Context): number {
  return scope === inlineScope ? inlineBranch!.base : scope[LAYOUT].bindings!;
}

/**
 * Empties the slots of a branch rendered inline (see `InlineBranch`), as {@link clear} empties a scope: removes its
 * nodes from the node they are inserted into, from the last to the first, disposes the effects of its bindings, then
 * runs its cleanups.
 *
 * @param scope - The scope holding the block.
 * @param branch - The branch.
 * @param detach - Whether the nodes are removed from the DOM.
 * @param parentNode - The node the nodes are removed from, only if they are still there: `null` to remove them from the
 *   one they are inserted into, as a scope tracking no node does.
 * @param leave - Whether the nodes registered with `onLeave` wait before leaving the DOM (see {@link clear}): only
 *   when the block replaces the branch, never when the scope holding it is cleared.
 */
export function clearInline(scope: _Context, branch: InlineBranch, detach: boolean, parentNode: Node | null, leave = false): void {
  const { base, nodes, sites, cleanup } = branch;
  if (detach) {
    const leaves = leave && leaving !== null && leaving.holds(scope);
    for (let i = nodes.length - 1; i >= 0; i--) {
      const node = scope[base + nodes[i]] as Element | null | undefined;
      const current = membersOf(node)?.parentNode;
      if (current && (parentNode === null || current === parentNode) && !(leaves && leaving!.start(node!, node!, current, scope))) {
        _removeNode(current, node!);
      }
    }
  }

  if (sites) {
    disposeSites(scope, sites, base);
  }

  if (cleanup !== undefined) {
    forEachCleanup(scope, base + cleanup, runCleanupReporting, undefined);
  }

  // Emptied as created: a binding not bound yet is passed over by a refresh
  scope.fill(undefined, base, base + branch.size);
}

/**
 * Visits the branches rendered inline into a scope (see `InlineBranch`), in the order of the containers of their blocks.
 *
 * @template Argument - What the visit receives besides the scope and the branch.
 * @param scope - The scope.
 * @param visit - The visit, a function of a module, never a closure.
 * @param argument - What the visit receives besides the scope and the branch.
 */
export function forEachInline<Argument>(scope: _Context, visit: (scope: _Context, branch: InlineBranch, argument: Argument) => void, argument: Argument): void {
  const { containers } = scope[LAYOUT];
  if (containers === undefined) {
    return;
  }

  for (let i = containers; i < scope.length; i += CONTAINER_SLOTS) {
    const content = scope[i + CONTENT] as Container;
    if (isInline(content)) {
      visit(scope, content, argument);
    }
  }
}

/**
 * Visits the scopes the containers of a scope hold, in the order of the containers, the rows of a `@for` in their order:
 * each container is read when its turn comes, so that visiting a scope may change the ones after it.
 *
 * @template Argument - What the visit receives besides the scope.
 * @param scope - The scope.
 * @param visit - The visit, a function of a module, never a closure.
 * @param argument - What the visit receives besides the scope.
 */
export function forEachChild<Argument>(scope: _Context, visit: (child: _Context, argument: Argument) => void, argument: Argument): void {
  const { containers } = scope[LAYOUT];
  if (containers === undefined) {
    return;
  }

  for (let i = containers; i < scope.length; i += CONTAINER_SLOTS) {
    const content = scope[i + CONTENT] as Container;
    // The keys tell a @for, whose content is the list of its rows, from a block showing a scope
    if (Array.isArray(scope[i + KEYS])) {
      const rows = content as readonly _Context[];
      for (let j = 0; j < rows.length; j++) {
        visit(rows[j], argument);
      }
    } else if (Array.isArray(content)) {
      visit(content as _Context, argument);
    }
  }
}

/**
 * Returns the slot after the last node at the top of the block of a scope: the first binding, the first container, or
 * the end of the scope.
 *
 * @param scope - The scope.
 * @returns The slot.
 */
export function nodesEnd(scope: _Context): number {
  const layout = scope[LAYOUT];
  return layout.bindings ?? layout.containers ?? scope.length;
}

/**
 * Registers a node at the top of the block of a scope in the slot the compiler gave it, so that the scope removes it
 * from the node it is inserted into when it is cleared, if it is still there. Only the nodes rendered at the top of a
 * block get a slot, all inserted into the same node: the ones rendered into an element of the template are removed with
 * the element, and the root of a render keeps none, its nodes staying in the shadow root of its component, removed
 * with it.
 *
 * Lets a caller register the node before binding what it binds to the node, and insert the node afterwards. A node never
 * inserted, as the element whose bindings threw in the content of a `@try`, or moved into another node, is not removed.
 *
 * @param node - The node to track.
 * @param parentNode - The node the node is inserted into: the same for every node a scope tracks.
 * @param scope - The scope owning the node.
 * A node at the top of a branch rendered inline (see {@link renderInline}) is kept in the slot of the branch, counted
 * from its first one: it is inserted into the node of the block, not the one of the scope.
 *
 * @param slot - The slot of the node in the scope, `undefined` for a node no scope tracks.
 * @throws In development, when the scope tracks nodes inserted into another node.
 */
export function trackNode(node: Node, parentNode: Node, scope: _Context, slot: number | undefined): void {
  if (slot === undefined) {
    return;
  }

  if (scope === inlineScope) {
    scope[inlineBranch!.base + slot] = node;
    return;
  }

  const current = scope[PARENT_NODE];
  if (current === null) {
    scope[PARENT_NODE] = parentNode;
  } else if (DEV_MODE && current !== parentNode) {
    throw new Error('A scope tracks the nodes inserted into a single node: this one is inserted into another node');
  }

  scope[slot] = node;
}

/**
 * Registers what a scope runs or disposes when it is cleared: a function is called, an object, as an effect, is disposed
 * with its `dispose()`, so that it is registered without a closure calling it, and a binding reading variables of the
 * template has its effect, if any, disposed, and runs again when the scope is refreshed with one of them (see
 * {@link refresh}). The cleanups of a branch rendered inline (see {@link renderInline}) go to the slot of the branch.
 *
 * @param scope - The scope.
 * @param cleanup - The cleanup to register.
 */
export function addCleanup(scope: _Context, cleanup: Cleanup): void {
  pushCleanup(scope, scope === inlineScope ? inlineBranch!.base + inlineBranch!.cleanup! : CLEANUP, cleanup);
}

/**
 * Registers what a scope runs or disposes when it is cleared, as {@link addCleanup}, but always among the cleanups of
 * the scope itself, never in the slot of a branch being rendered inline into it (see {@link renderInline}): what code
 * of a component or of a directive creates (`effect()`, `createComponent()`) lives as long as the component or the
 * directive, whichever template is rendering when that code runs. A child of the branch dispatching an event its
 * parent handles at once, a method an expression calls, run the code of the parent while the branch renders into the
 * scope of the parent: routed to the branch, its effect was disposed when the branch was hidden, or lost in a slot
 * nothing walks when the branch reserves none.
 *
 * @param scope - The scope.
 * @param cleanup - The cleanup to register.
 */
export function addOwnCleanup(scope: _Context, cleanup: Cleanup): void {
  pushCleanup(scope, CLEANUP, cleanup);
}

/**
 * Unregisters a cleanup registered with {@link addCleanup}, so that it no longer runs when the scope is cleared.
 *
 * @param scope - The scope.
 * @param cleanup - The cleanup to unregister.
 */
export function removeCleanup(scope: _Context, cleanup: Cleanup): void {
  const current = scope[CLEANUP];
  if (current === cleanup) {
    scope[CLEANUP] = null;
  } else if (Array.isArray(current)) {
    const index = current.indexOf(cleanup);
    if (index !== -1 && isVisited(scope, CLEANUP)) {
      // A visit moves through the array: the hole keeps the next cleanups where they are
      (current as (Cleanup | null)[])[index] = null;
      (holedSlots ??= []).push(scope, CLEANUP);
    } else if (index !== -1) {
      // The last cleanup left is kept as it is, as the first one is
      current.length === 2 ? scope[CLEANUP] = current[1 - index] : current.splice(index, 1);
    }
  }
}

/**
 * Tells whether the cleanups of a slot are being visited (see {@link visitedSlots}).
 *
 * @param scope - The scope.
 * @param slot - The slot.
 * @returns `true` while a visit moves through them.
 */
function isVisited(scope: _Context, slot: number): boolean {
  for (let i = 0; i < visitedSlots.length; i += 2) {
    if (visitedSlots[i] === scope && visitedSlots[i + 1] === slot) {
      return true;
    }
  }

  return false;
}

/**
 * Takes the holes out of the slots they were left in (see {@link holedSlots}), unless the slot no longer holds them: a
 * scope cleared empties its slots.
 */
function compactHoles(): void {
  const slots = holedSlots!;
  holedSlots = null;
  for (let i = 0; i < slots.length; i += 2) {
    const scope = slots[i] as _Context;
    const slot = slots[i + 1] as number;
    const current = scope[slot] as (Cleanup | null)[] | Cleanup | null | undefined;
    // A slot holed twice is compacted the first time
    if (Array.isArray(current) && current.includes(null)) {
      scope[slot] = current.filter(cleanup => cleanup !== null);
    }
  }
}

/**
 * Runs a cleanup of a scope ahead of its clearing, unregistering it (see {@link removeCleanup}): what the disposer of
 * an effect of a component does. A cleanup no longer registered runs all the same, as one disposing an effect, which
 * does nothing the second time.
 *
 * @param scope - The scope.
 * @param cleanup - The cleanup.
 */
export function releaseCleanup(scope: _Context, cleanup: Cleanup): void {
  removeCleanup(scope, cleanup);
  runCleanup(cleanup);
}

/**
 * Returns how the nodes rendered in a scope are got: the strategy of the branch, while one is rendered inline into it
 * (see {@link renderInline}).
 *
 * @param scope - The scope.
 * @returns The strategy.
 */
export function getNodeStrategy(scope: _Context): NodeStrategy {
  if (scope === inlineScope) {
    return inlineStrategy;
  }

  // No hydration running: every scope creates its nodes
  return strategyCount ? strategies.get(scope) ?? CREATE_NODES : CREATE_NODES;
}

/**
 * Sets how the nodes rendered in a scope, and in the scopes it holds, are got: once a hydration ends, they all create
 * what they render from then on.
 *
 * @param scope - The scope.
 * @param nodeStrategy - The strategy.
 */
export function setNodeStrategy(scope: _Context, nodeStrategy: NodeStrategy): void {
  setStrategy(scope, nodeStrategy);
  forEachCleanup(scope, CLEANUP, setHeldNodeStrategy, nodeStrategy);
  forEachChild(scope, setNodeStrategy, nodeStrategy);
}

/**
 * Sets how the nodes rendered in a scope are got, without changing the scopes it holds: the strategy of the children of
 * an element, for the time they are rendered (see `renderElement`).
 *
 * @param scope - The scope.
 * @param nodeStrategy - The strategy.
 */
export function swapNodeStrategy(scope: _Context, nodeStrategy: NodeStrategy): void {
  if (scope === inlineScope) {
    inlineStrategy = nodeStrategy;
  } else {
    setStrategy(scope, nodeStrategy);
  }
}

/**
 * Moves the cleanups of a scope to another one, leaving it empty: a staging scope, collecting what is created before the
 * scope it belongs to exists (the effects, the components `createComponent` creates), hands them over to it. A scope
 * moved to itself keeps its cleanups: the host directives of a component connected again all connect to the same scope,
 * the staging one of each but the first.
 *
 * @param scope - The staging scope.
 * @param target - The scope receiving the cleanups.
 */
export function moveTo(scope: _Context, target: _Context): void {
  if (scope === target) {
    return;
  }

  const cleanup = scope[CLEANUP];
  if (Array.isArray(cleanup)) {
    for (let i = 0; i < cleanup.length; i++) {
      addOwnCleanup(target, cleanup[i]);
    }
  } else if (cleanup) {
    addOwnCleanup(target, cleanup);
  }

  scope[CLEANUP] = null;
}

/**
 * Clears a scope: removes its nodes from the DOM, runs its cleanups, then clears the scopes it holds, and empties its
 * slots, the ones of its variables apart, so that a scope the runtime reuses, as the one of an element structural
 * directives are applied to, is ready for the next render.
 *
 * The nodes are removed first, from the last to the first, only from the node they were inserted into and only if they
 * are still there: a node moved elsewhere, or never inserted, is left where it is. A scope told not to remove them leaves
 * the DOM as it is: its nodes are inside a node removed already, or in the shadow root of a component removed from the
 * DOM, which goes with the component (see `CustomElement`).
 *
 * The scopes of its containers are cleared after the cleanups, the ones of a `@for` in the order of their rows, each one
 * removing its own nodes when nothing removes them already (see {@link clearChild}): only the highest scope cleared
 * removes the nodes at its top, and the child scopes whose nodes are beside them, while the nodes inside them go with
 * them. The scopes its cleanups hold (see `ScopeHolder`) are cleared with the cleanups. The branches rendered inline
 * into it are emptied with the scopes of the containers, as the scopes of their own they stand for were: their nodes
 * are removed when they are beside the ones of the scope, or when it tracks none.
 *
 * A block replacing what it shows (a branch of an `@if` or of a `@switch`, the rows of a `@for` gone) passes the scope
 * holding it: the nodes at the top of the scope registered with `onLeave` stay in the DOM, leaving (see
 * {@link LeavingHooks}), while everything else is disposed at once. Only the nodes at the top wait: the scopes inside
 * this one, and the nodes inside the ones waiting, leave with them. A component among them stays alive until it leaves,
 * and what it renders of the templates of the scope keeps what it shows (see {@link suspendHeld}).
 *
 * @param scope - The scope.
 * @param detach - Whether the nodes are removed from the DOM. Defaults to `true`.
 * @param holder - The scope holding the block replacing the scope, so that the nodes at its top registered with
 *   `onLeave` wait before leaving, held by it until they do: `null`, the default, removes them at once.
 */
export function clear(scope: _Context, detach = true, holder: _Context | null = null): void {
  /*
    Nodes are removed before the cleanups to let events fired on onDestroy actually work: the cleanups remove the
    listeners on the nodes, preventing the parent to listen the event emitted on the destruction of the element
  */
  const parentNode = scope[PARENT_NODE];
  if (detach && parentNode) {
    const leaves = holder !== null && leaving !== null && leaving.holds(scope);
    for (let i = nodesEnd(scope) - 1; i >= scope[LAYOUT].nodes; i--) {
      const node = scope[i] as Element | null | undefined;
      // The node where it was inserted, or the one standing for it where a directive placed it
      const removed = membersOf(node)?.parentNode === parentNode ? node : node && takePlacedNode?.(node);
      if (removed && !(leaves && leaving!.start(node!, removed, membersOf(removed).parentNode!, holder!))) {
        _removeNode(membersOf(removed).parentNode!, removed);
      }
    }
  }

  const { sites, bindings, containers } = scope[LAYOUT];
  if (sites) {
    disposeSites(scope, sites, bindings!);
  }

  forEachCleanup(scope, CLEANUP, runCleanupReporting, undefined);
  if (containers !== undefined) {
    const holder = detach ? scope : null;
    for (let i = containers; i < scope.length; i += CONTAINER_SLOTS) {
      const content = scope[i + CONTENT] as Container;
      if (Array.isArray(scope[i + KEYS])) {
        const rows = content as readonly _Context[];
        for (let j = 0; j < rows.length; j++) {
          clearChild(rows[j], holder);
        }
      } else if (Array.isArray(content)) {
        clearChild(content, holder);
      } else if (isInline(content)) {
        clearInline(scope, content, detach, parentNode);
      }
    }
  }

  if (heldCount !== 0) {
    suspendHeld(scope);
  }

  scope[PARENT_NODE] = null;
  scope[CLEANUP] = null;
  // Its variables stay: a component leaving may still render a template the scope, or one inside it, declares
  // Emptied as created: the refresh running, whose binding cleared the scope, passes over the bindings after it
  scope.fill(undefined, scope[LAYOUT].nodes);
  // A scope adopting nodes, cleared while the hydration runs, is not kept by the map of the strategies
  setStrategy(scope, CREATE_NODES);
  // Its nodes gone, it is marked again by the next handler registered in it: a mark left takes room in the set for good
  leaving?.forget(scope);
}

/**
 * Suspends a scope, as the component holding it is removed from the document with the DOM APIs (see `CustomElement`):
 * the effects of its bindings stop watching the signals, keeping what they rendered, the objects among its cleanups let
 * go of what holds them from outside the component (the window listening to a `@HostListener`, see `Unlistener`), the
 * nodes leaving go at once, and so do the scopes it holds, its containers and the branches rendered inline into it
 * included. Its nodes, its variables and the listeners of its nodes stay: nothing outside of the component holds the
 * scope any longer, so that a component never inserted again is collected, and {@link resumeScope} takes it back as it
 * was.
 *
 * @param scope - The scope.
 */
export function suspendScope(scope: _Context): void {
  visitScope(scope, true);
}

/**
 * Resumes a scope suspended by {@link suspendScope}, as the component holding it is inserted again: every effect watches
 * the signals again and runs at once when one it read changed meanwhile, the scope first, then the scopes it holds, in
 * the order of their containers, each one read when its turn comes, so that an effect of a block replacing its content
 * resumes the new one, rendered watching already, and never the one it cleared.
 *
 * A refresh may be running, the one of a `@for` moving the row that holds the component: it is no refresh of this scope,
 * so the effects run as if there were none. Joined to it, a second effect refreshing the same scopes, a `@let` and then
 * another one, would leave them with the values the first one refreshed them with.
 *
 * @param scope - The scope.
 */
export function resumeScope(scope: _Context): void {
  const outerIds = changedIds;
  const outerScopes = refreshedScopes;
  const outerResuming = resuming;
  changedIds = null;
  refreshedScopes = new Set();
  resuming = true;
  try {
    visitScope(scope, false);
  } finally {
    resuming = outerResuming;
    changedIds = outerIds;
    refreshedScopes = outerScopes;
  }
}

/**
 * Suspends or resumes a scope (see {@link suspendScope} and {@link resumeScope}): its bindings, its cleanups, then the
 * scopes and the branches its containers hold. An error of an effect resuming is reported as the one of a run of the
 * queue, and the others resume all the same.
 *
 * @param scope - The scope.
 * @param suspending - `true` to suspend it, `false` to resume it.
 */
function visitScope(scope: _Context, suspending: boolean): void {
  const { sites, bindings, containers } = scope[LAYOUT];
  if (sites) {
    visitSites(scope, sites, bindings!, suspending);
  }

  forEachCleanup(scope, CLEANUP, visitCleanup, suspending);
  if (containers === undefined) {
    return;
  }

  for (let i = containers; i < scope.length; i += CONTAINER_SLOTS) {
    const content = scope[i + CONTENT] as Container;
    if (Array.isArray(scope[i + KEYS])) {
      const rows = content as readonly _Context[];
      for (let j = 0; j < rows.length; j++) {
        visitScope(rows[j], suspending);
      }
    } else if (Array.isArray(content)) {
      visitScope(content as _Context, suspending);
    } else if (isInline(content)) {
      const { base, sites, cleanup } = content;
      if (sites) {
        visitSites(scope, sites, base, suspending);
      }

      if (cleanup !== undefined) {
        forEachCleanup(scope, base + cleanup, visitCleanup, suspending);
      }
    }
  }
}

/**
 * Suspends or resumes the effects of the bindings a scope keeps in its slots (see `BindingSite`).
 *
 * @param scope - The scope.
 * @param sites - The bindings.
 * @param base - The slot their slots are counted from.
 * @param suspending - `true` to suspend them, `false` to resume them.
 */
function visitSites(scope: _Context, sites: readonly BindingSite[], base: number, suspending: boolean): void {
  for (let i = 0; i < sites.length; i++) {
    const effect = scope[base + sites[i].effect!] as Effect | number | undefined;
    if (typeof effect === 'object') {
      visitReporting(effect, suspending);
    }
  }
}

/**
 * Suspends or resumes a cleanup of a scope (see {@link suspendScope}): the effect of a binding, the scope a cleanup holds,
 * or an object suspending itself. A function, a listener of a node of the component, stays as it
 * is.
 *
 * @param cleanup - The cleanup.
 * @param suspending - `true` to suspend it, `false` to resume it.
 */
function visitCleanup(cleanup: Cleanup, suspending: boolean): void {
  if (typeof cleanup === 'function') {
    return;
  }

  if ('reads' in cleanup) {
    if (typeof cleanup.effect === 'object') {
      visitReporting(cleanup.effect, suspending);
    }
  } else if ('scope' in cleanup) {
    visitScope(cleanup.scope, suspending);
  } else {
    visitReporting(cleanup, suspending);
  }
}

/**
 * Suspends or resumes an effect or an object, reporting its error (the `unwatched` callback of a signal, the
 * `onDisconnect` of a directive) as the one of a run of the queue of the effects, in a microtask, so that the rest of the
 * component is suspended or resumed all the same.
 *
 * @param item - The effect or the object, passed over when it has nothing to do.
 * @param suspending - `true` to suspend it, `false` to resume it.
 */
function visitReporting(item: { suspend?(): void; resume?(): void }, suspending: boolean): void {
  try {
    suspending ? item.suspend?.() : item.resume?.();
  } catch (error) {
    reportError(error);
  }
}

/**
 * Mounts a node into the DOM and binds it to the lifecycle of a scope: registers the node with the scope, which removes
 * it from `parentNode` when it is cleared, and inserts it into `parentNode` at the given position.
 *
 * @param node - The node to mount.
 * @param parentNode - The node to insert the node into: an element, or the shadow root of a component.
 * @param scope - The scope owning the node.
 * @param referenceNode - The node to insert relative to (same semantics as `Node.insertBefore`). If `null`, the node is
 *   appended at the end of `parentNode`.
 * @param slot - The slot of the node in the scope, `undefined` for a node no scope tracks (see {@link trackNode}).
 */
export function mountNode(node: Node, parentNode: Node, scope: _Context, referenceNode: Node | null = null, slot?: number): void {
  trackNode(node, parentNode, scope, slot);
  membersOf(parentNode).insertBefore(node, referenceNode);
}

/**
 * Creates a Comment node used as a positional placeholder for dynamic content (`_if`, `_for`). It is inserted
 * immediately, in order, and stays in place for the entire lifetime of the scope: any future insertion of dynamic
 * content is done via `insertBefore(node, anchor)`, guaranteeing the correct position even when sibling constructs
 * update independently and asynchronously.
 *
 * @param label - Textual label for the comment, useful for debugging to visually distinguish in the DOM which construct
 *   generated the anchor.
 * @param parentNode - The node the anchor is inserted into: an element, or the shadow root of a component.
 * @param scope - The scope the anchor is bound to, which removes it from the DOM when it is cleared.
 * @param referenceNode - The node to insert the anchor relative to (same semantics as `Node.insertBefore`). If `null`,
 *   the anchor is appended at the end of `parentNode`.
 * @param slot - The slot of the anchor in the scope, `undefined` for an anchor no scope tracks (see {@link trackNode}).
 * @returns The created Comment node, to be used as the reference point for future insertions of dynamic content via
 *   `insertBefore(node, anchor)`.
 */
export function createAnchor(label: string, parentNode: Node, scope: _Context, referenceNode: Node | null = null, slot?: number): Comment {
  const anchor = document.createComment(label);
  mountNode(anchor, parentNode, scope, referenceNode, slot);
  return anchor;
}

/**
 * Tells whether a node is leaving the DOM, waiting for its handler (see `onLeave`).
 *
 * @param node - The node.
 * @returns `true` while the node is leaving.
 */
export function isLeaving(node: Node): boolean {
  return leaving !== null && leaving.has(node);
}

/**
 * Returns the first node, from the given one on through its next siblings, that is not leaving the DOM (see
 * {@link isLeaving}): the position the blocks compare their nodes with.
 *
 * @param node - The node to start from.
 * @returns The node, `null` when it and every sibling after it are leaving.
 */
export function nextStaying(node: Node | null): Node | null {
  let current = node;
  while (current !== null && isLeaving(current)) {
    current = membersOf(current).nextSibling;
  }

  return current;
}

/**
 * Leaves out of the elements a query found the ones leaving the DOM, and the ones inside them (see {@link isLeaving}):
 * they are no longer part of the template.
 *
 * @template Found - The type of the elements.
 * @param elements - The elements found.
 * @returns The elements as they are while no node is leaving, otherwise the ones staying.
 */
export function withoutLeaving<Found extends Element>(elements: Found[]): Found[] {
  return leaving === null ? elements : leaving.without(elements);
}

/**
 * Tells whether an element is leaving the DOM, or inside a node leaving it (see {@link isLeaving}).
 *
 * @param element - The element.
 * @returns `true` when the element goes with a node leaving.
 */
export function goesWithLeaving(element: Element): boolean {
  return leaving !== null && leaving.goesWith(element);
}

/**
 * Tells whether a container holds a branch rendered inline, an object, rather than a scope, the rows of a `@for`, which
 * are arrays, or nothing.
 *
 * @param content - What the container holds.
 * @returns `true` for a branch rendered inline.
 */
function isInline(content: Container): content is InlineBranch {
  return !!content && !Array.isArray(content);
}

/**
 * Adds a cleanup to a slot holding cleanups (see {@link addCleanup}).
 *
 * N.B. Deliberate, to save memory: a lone cleanup is kept as it is, and the ones after it in an array of their exact
 * number, replaced by a longer one each time a cleanup is added, up to {@link EXACT_ITEMS}. A `push` into an array of
 * the exact length makes room for sixteen more items: the third cleanup of a scope cost it 64 bytes of room it never
 * used, as the listeners, the directives and the effects of every element or component holding a few of them. What
 * runs the cleanups follows the array replacing the one it runs (see {@link forEachCleanup}). Do not `push` into the
 * small arrays.
 *
 * @param scope - The scope.
 * @param slot - The slot.
 * @param cleanup - The cleanup.
 */
export function pushCleanup(scope: _Context, slot: number, cleanup: Cleanup): void {
  const current = scope[slot] as Cleanup | Cleanup[] | null | undefined;
  if (!Array.isArray(current)) {
    scope[slot] = current ? [current, cleanup] : cleanup;
  } else {
    scope[slot] = appendExact(current, cleanup);
  }
}

/**
 * Adds an item to a list living as long as what it belongs to, in an array of their exact number: a `push` would
 * reserve sixteen more slots for one item (see {@link EXACT_ITEMS}).
 *
 * @template Item - The type of the items.
 * @param list - The list.
 * @param item - The item, never an array.
 * @returns The list holding the item, to keep in place of the one given: another array while it is short.
 */
export function appendExact<Item>(list: Item[], item: Item): Item[] {
  if (list.length < EXACT_ITEMS) {
    return list.concat(item);
  }

  list.push(item);
  return list;
}

/**
 * Disposes the effects of the bindings a scope keeps in its slots (see `BindingSite`).
 *
 * @param scope - The scope.
 * @param sites - The bindings.
 * @param base - The slot their slots are counted from.
 */
function disposeSites(scope: _Context, sites: readonly BindingSite[], base: number): void {
  for (let i = 0; i < sites.length; i++) {
    disposeReporting(scope[base + sites[i].effect!] as Effect | number | undefined);
  }
}

/**
 * Disposes the effect of a binding, reporting its error (the `unwatched` callback of a signal) in a microtask: it stops
 * neither the other effects from being disposed, nor what comes after them.
 *
 * @param effect - The effect, if any: a binding whose last run read no signal keeps its creation number in its place.
 */
export function disposeReporting(effect: Effect | number | null | undefined): void {
  if (!effect || typeof effect === 'number') {
    return;
  }

  try {
    effect.dispose();
  } catch (error) {
    reportError(error);
  }
}

/**
 * Visits the cleanups of a slot holding them (see {@link addCleanup}), in the order they were registered, the ones
 * registered meanwhile included when the slot held several already: the array holding them is read as it is at each
 * step, and so is the longer one replacing it when a cleanup is added (see {@link pushCleanup}). A cleanup removed
 * meanwhile is not visited, and leaves a hole until no slot is visited anymore (see {@link visitedSlots}). None is
 * visited once the scope is cleared meanwhile, which ran them all.
 *
 * @template Argument - What the visit receives besides the cleanup.
 * @param scope - The scope.
 * @param slot - The slot.
 * @param visit - The visit, a function of a module, never a closure.
 * @param argument - What the visit receives besides the cleanup.
 */
function forEachCleanup<Argument>(scope: _Context, slot: number, visit: (cleanup: Cleanup, argument: Argument) => void, argument: Argument): void {
  let cleanups = scope[slot] as Cleanup | (Cleanup | null)[] | null | undefined;
  if (!Array.isArray(cleanups)) {
    if (cleanups) {
      visit(cleanups, argument);
    }

    return;
  }

  visitedSlots.push(scope, slot);
  try {
    for (let i = 0; scope[slot]; i++) {
      if (i >= cleanups.length) {
        const current = scope[slot] as Cleanup | (Cleanup | null)[];
        if (current === cleanups || !Array.isArray(current) || current.length <= i) {
          return;
        }

        // The cleanups added meanwhile follow the ones visited, in the array that took the place of this one
        cleanups = current;
      }

      // A cleanup removed meanwhile left a hole
      const cleanup = cleanups[i];
      if (cleanup !== null) {
        visit(cleanup, argument);
      }
    }
  } finally {
    visitedSlots.length -= 2;
    if (holedSlots !== null && visitedSlots.length === 0) {
      compactHoles();
    }
  }
}

/**
 * Runs a cleanup of a scope being cleared, reporting its error in a microtask: a cleanup throwing, as the `onDestroy`
 * of a directive, does not stop the other cleanups nor the rest of the clearing, or the listeners, the effects and the
 * scopes after it would stay alive.
 *
 * @param cleanup - The cleanup.
 */
function runCleanupReporting(cleanup: Cleanup): void {
  try {
    runCleanup(cleanup);
  } catch (error) {
    reportError(error);
  }
}

/**
 * Runs again the bindings a scope keeps in its slots reading a variable changed in the refresh running, reading the
 * identifiers at each binding: the ones a `@let` adds while the scope runs reach the bindings after it, and the ones
 * before it reading them run again (see {@link refreshSitesReading}). The bindings queued for a signal are settled too
 * (see {@link refreshScope}).
 *
 * @param scope - The scope.
 * @param sites - The bindings, in the order the compiler generated them.
 * @param base - The slot their slots are counted from.
 */
function refreshSites(scope: _Context, sites: readonly BindingSite[], base: number): void {
  refreshSitesReading(scope, sites, base, sites.length, 0, isSettling());
}

/**
 * Runs again the bindings among the first ones of a scope reading the identifiers of the refresh running, from one of them
 * on, read at each binding. When one of the bindings, a `@let`, adds identifiers, the bindings after it read them at their
 * turn, and the ones before it reading them run again.
 *
 * N.B. Deliberate: the compiler lists the `@let` of a scope before its other bindings, so that what a block of the scope
 * renders in the refresh reads their new values, but the `@let` themselves in the order it generates them, the children
 * of an element after the siblings of the element: one nested in an element is listed after a sibling reading it
 * (`<div>@let b = a + 1;</div>@let c = b * 2;`). Running again the ones before it costs a comparison per `@let` run
 * again, instead of the compiler sorting them by what they read.
 *
 * @param scope - The scope.
 * @param sites - The bindings.
 * @param base - The slot their slots are counted from.
 * @param end - How many of the first bindings are visited.
 * @param from - The index of the first identifier read: the ones before it already reached the bindings.
 * @param settling - Whether the effects of the bindings reading none of them are settled.
 */
function refreshSitesReading(scope: _Context, sites: readonly BindingSite[], base: number, end: number, from: number, settling: boolean): void {
  for (let i = 0; i < end; i++) {
    const site = sites[i];
    const before = changedIds!;
    if (site.reads && readsAny(site.reads, before, from)) {
      rerunSite(scope, site, base);
    } else if (settling) {
      settle(scope[base + site.effect!] as Effect | number | undefined);
    }

    if (changedIds !== before) {
      refreshSitesReading(scope, sites, base, i, before.length, false);
    }
  }
}

/**
 * Tells whether the effects of a scope being refreshed have to be settled (see {@link refreshScope}): only when some are
 * queued, or may have missed a change while they were suspended.
 *
 * @returns `true` when they have to.
 */
function isSettling(): boolean {
  return resuming || _effectsQueued();
}

/**
 * Runs before its turn an effect queued for a signal, or not resumed yet, its error reported as the queue does.
 *
 * @param item - The effect, or anything else a scope may keep in its place, passed over when it has nothing to settle.
 */
function settle(item: Unlistener | number | null | undefined): void {
  if (typeof item !== 'object' || !item?.settle) {
    return;
  }

  try {
    resuming && item.resume?.();
    item.settle();
  } catch (error) {
    reportError(error);
  }
}

/**
 * Returns the scope some scopes up the chain of the declaring scopes.
 *
 * @param scope - The scope to start from.
 * @param depth - How many scopes up, `0` for the scope itself.
 * @returns The scope.
 */
function ancestorOf(scope: _Context, depth: number): _Context {
  let ancestor = scope;
  for (let i = 0; i < depth; i++) {
    ancestor = ancestor[PARENT]!;
  }

  return ancestor;
}

/**
 * Throws the error of a variable read before it is initialized, naming it from the layout of its scope.
 *
 * @param scope - The scope declaring the variable.
 * @param slot - The slot of the variable.
 * @param value - The value marking it uninitialized.
 * @throws A `ReferenceError` naming the variable.
 */
function throwUninitialized(scope: _Context, slot: number, value: unknown): never {
  const name = scope[LAYOUT].variables?.[slot - HEADER];
  throw new ReferenceError(value === UNINITIALIZED.element
    ? `Element ref "${name}" is read before the element it names is rendered`
    : `@let "${name}" is read before its declaration is rendered`);
}

/**
 * Keeps the strategy of a scope (see {@link strategies}): a strategy other than creating the nodes is kept, creating the
 * nodes drops the one kept, if any.
 *
 * @param scope - The scope.
 * @param nodeStrategy - The strategy.
 */
function setStrategy(scope: _Context, nodeStrategy: NodeStrategy): void {
  if (nodeStrategy !== CREATE_NODES) {
    if (!strategies.has(scope)) {
      strategyCount++;
    }

    strategies.set(scope, nodeStrategy);
  } else if (strategies.delete(scope)) {
    strategyCount--;
  }
}

/**
 * Runs a cleanup of a scope being cleared (see {@link addCleanup}).
 *
 * @param cleanup - The cleanup.
 */
function runCleanup(cleanup: Cleanup): void {
  if (typeof cleanup === 'function') {
    cleanup();
  } else if ('reads' in cleanup) {
    const { effect } = cleanup;
    // The run clearing its own scope finds the binding stopped (see `rerunBinding`)
    cleanup.effect = undefined;
    if (typeof effect === 'object') {
      effect.dispose();
    }
  } else if ('scope' in cleanup) {
    // A scope held outside of the containers renders nothing beside the nodes of the scope holding it: it removes its own
    clear(cleanup.scope);
    // The branch being applied finds itself unbound (see `applyBranch`)
    cleanup.current = undefined;
  } else {
    cleanup.dispose();
  }
}

/**
 * Gives its strategy to the scope a cleanup holds, if any (see {@link setNodeStrategy}).
 *
 * @param cleanup - The cleanup.
 * @param nodeStrategy - The strategy.
 */
function setHeldNodeStrategy(cleanup: Cleanup, nodeStrategy: NodeStrategy): void {
  if (typeof cleanup !== 'function' && 'scope' in cleanup) {
    setNodeStrategy(cleanup.scope, nodeStrategy);
  }
}

/**
 * Runs again the bindings of a scope reading a variable changed in the refresh running, then refreshes the scopes inside
 * it it has not refreshed yet (see {@link refresh}). The identifiers a `@let` of the scope adds while it runs (see
 * {@link propagate}) are dropped once the scope is done: the scopes beside it cannot read it.
 *
 * The effects of the scope still queued run before the scopes inside it are entered: a block whose condition changed
 * along with the variables, as the ones of a row whose list and another signal were set together, then removes a content
 * it rules out, instead of the refresh running the bindings of that content with a state it was never meant for
 * (`@if (user()) {{ user().name }}` with no user). One rule for every block, applied to the bindings and to the elements
 * with structural directives alike; the ones a component created by itself (`this.effect()`), held by the root scope,
 * keep their turn. Nothing is looked at while no effect is queued, as in the update of a list alone.
 *
 * @param scope - The scope.
 */
function refreshScope(scope: _Context): void {
  const ids = changedIds!;
  refreshedScopes.add(scope);
  const { sites, bindings, containers } = scope[LAYOUT];
  if (sites) {
    refreshSites(scope, sites, bindings!);
  }

  forEachCleanup(scope, CLEANUP, refreshCleanup, scope[PARENT] !== null && isSettling());
  if (heldCount !== 0) {
    refreshHeld(scope);
  }

  // The containers are read when their turn comes: a binding run again may have shown another branch, or other rows
  if (containers !== undefined) {
    for (let i = containers; i < scope.length; i += CONTAINER_SLOTS) {
      const content = scope[i + CONTENT] as Container;
      if (Array.isArray(scope[i + KEYS])) {
        const rows = content as readonly _Context[];
        for (let j = 0; j < rows.length; j++) {
          refreshChild(rows[j]);
        }
      } else if (Array.isArray(content)) {
        refreshChild(content as _Context);
      } else if (isInline(content) && content.sites) {
        refreshSites(scope, content.sites, content.base);
      }
    }
  }

  changedIds = ids;
}

/**
 * Refreshes the instances of templates the scope declares that other scopes render (see {@link holdInstance}), a copy
 * of them, as refreshing one may clear another.
 *
 * @param scope - The scope being refreshed.
 */
function refreshHeld(scope: _Context): void {
  const held = heldInstances.get(scope);
  if (!held) {
    return;
  }

  // For the instances suspended, which catch up once they resume
  if (held.changes) {
    held.refreshes++;
    for (let i = 0; i < changedIds!.length; i++) {
      held.changes.set(changedIds![i], held.refreshes);
    }
  }

  const instances = held.instances.slice();
  for (let i = 0; i < instances.length; i++) {
    refreshChild(instances[i]);
  }
}

/**
 * Suspends the instances of the templates a scope being cleared declares that are still in the document, in a component
 * leaving the DOM with `onLeave` (or in one other code moved out of the block): they keep what they show, as the rest of
 * the content of the scope does, instead of following signals that may no longer hold what it was rendered for.
 *
 * @param scope - The scope being cleared.
 */
function suspendHeld(scope: _Context): void {
  const held = heldInstances.get(scope);
  if (!held) {
    return;
  }

  // A copy: each instance suspended leaves the list
  const instances = held.instances.slice();
  for (let i = 0; i < instances.length; i++) {
    // Out of the document, the component rendering it is being destroyed, and the instance with it
    if (membersOf(instances[i][PARENT_NODE])?.isConnected !== false) {
      suspendScope(instances[i]);
    }
  }
}

/**
 * Refreshes a scope inside the one being refreshed, unless the refresh running already did, or created it.
 *
 * @param child - The scope.
 */
function refreshChild(child: _Context): void {
  if (!refreshedScopes.has(child)) {
    refreshScope(child);
  }
}

/**
 * Clears a scope of a container of a scope being cleared, removing its nodes from the DOM when nothing removes them
 * already: when the parent removes its own, the child removes the ones beside them, in the same node, but not the ones
 * inside them, which go with them; when it does not, nothing of its subtree does. A child tracking no node, or under a
 * scope tracking none, removes its nodes, if any, since nothing tells where they are.
 *
 * N.B. Deliberate, to save time and memory: deciding by the node the nodes of the child are inserted into, which every
 * scope keeps (see `PARENT_NODE`), instead of a flag the compiler would write for every block, or of a scope removing
 * every node of its subtree one by one. The parent travels as the argument of the visit, `null` when it keeps the DOM as
 * it is, so that the visit is a function of the module. Do not remove the nodes of the children unconditionally again:
 * clearing a row of a `@for` would remove every node of its cells, and disconnecting a component every node of its
 * template.
 *
 * @param child - The child scope.
 * @param parent - The scope being cleared, `null` when it does not remove its nodes.
 */
function clearChild(child: _Context, parent: _Context | null): void {
  const parentNode = child[PARENT_NODE];
  clear(child, parent !== null && (parentNode === null || parent[PARENT_NODE] === null || parentNode === parent[PARENT_NODE]));
}

/**
 * Tells whether a binding reads one of the variables changed.
 *
 * @param reads - The identifiers of the variables the binding reads.
 * @param ids - The identifiers of the variables changed.
 * @param from - The index of the first of them to look at.
 * @returns `true` when one identifier is in both.
 */
function readsAny(reads: readonly number[], ids: readonly number[], from = 0): boolean {
  for (let i = 0; i < reads.length; i++) {
    for (let j = from; j < ids.length; j++) {
      if (reads[i] === ids[j]) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Runs a cleanup of a scope again when it is a binding reading one of the variables changed in the refresh running, and
 * refreshes the scope it holds, if any (see {@link refresh}).
 *
 * @param cleanup - The cleanup.
 * @param settling - Whether what the cleanup has queued runs first (see {@link refreshScope}).
 */
function refreshCleanup(cleanup: Cleanup, settling: boolean): void {
  if ('reads' in cleanup) {
    if (readsAny(cleanup.reads, changedIds!)) {
      rerunBinding(cleanup);
    } else if (settling) {
      settle(cleanup.effect);
    }
  } else if ('scope' in cleanup) {
    refreshChild(cleanup.scope);
  } else if (settling) {
    settle(cleanup);
  }
}

/**
 * Runs a binding again, with the current values of the variables: the run decides again whether it is an effect (see
 * `_runBinding`), so its previous effect, if any, is disposed, its creation number kept. When the run throws, the binding stays as it was and the
 * error is reported in a microtask, as the one of an effect run by the queue: the refresh goes on. When the run clears
 * the scope of the binding, as one destroying its component, the binding is over, and so is the effect of the run.
 *
 * @param binding - The binding.
 */
function rerunBinding(binding: Binding): void {
  const previous = binding.effect;
  let effect: Effect | number;
  try {
    effect = _runBinding(binding.callback, binding.first, binding.second, binding.third, previous);
  } catch (error) {
    queueMicrotask(() => {
      throw error;
    });
    return;
  }

  if (binding.effect !== previous) {
    disposeReporting(effect);
    return;
  }

  disposeReporting(previous);
  binding.effect = effect;
}

/**
 * Runs again a binding a scope keeps in its slots (see `BindingSite`), with its target and the current values of the
 * variables, as {@link rerunBinding} does: its previous effect, if any, is disposed. A binding not bound yet, whose
 * effect slot is still empty, is passed over: its first run reads the current values. So is one whose scope, or branch,
 * was cleared by a binding before it, and the default value of a parameter given a value, whose number is negative (see
 * `_parameter`).
 *
 * @param scope - The scope.
 * @param site - The binding.
 * @param base - The first slot of the bindings of the scope.
 */
function rerunSite(scope: _Context, site: BindingSite, base: number): void {
  const slot = base + site.effect!;
  const previous = scope[slot] as Effect | number | undefined;
  if (previous === undefined || typeof previous === 'number' && previous < 0) {
    return;
  }

  let effect: Effect | number;
  try {
    effect = _runBinding(site.update!, scope, targetOf(scope, site, base), site, previous);
  } catch (error) {
    queueMicrotask(() => {
      throw error;
    });
    return;
  }

  // Cleared by its own run
  if (scope[slot] !== previous) {
    disposeReporting(effect);
    return;
  }

  disposeReporting(previous);
  scope[slot] = effect;
}

/**
 * Gives what a binding a scope keeps in its slots is run again with: its target, the index of the slot of its target for
 * a binding keeping its last value (see `BindingSite.indexed`), `undefined` for a binding without target.
 *
 * @param scope - The scope.
 * @param site - The binding.
 * @param base - The first slot of the bindings of the scope.
 * @returns The target, or the index of its slot.
 */
function targetOf(scope: _Context, { target, indexed }: BindingSite, base: number): unknown {
  if (target === undefined) {
    return undefined;
  }

  return indexed ? base + target : scope[base + target];
}

/**
 * The cleanup of an instance of a template rendered outside of the scope declaring it (see {@link holdInstance}): once
 * the instance is cleared, the declaring scope no longer refreshes it. While the component rendering it is suspended,
 * the declaring scope does not hold it either, so that a component never inserted again is collected.
 */
class HeldInstance {
  /**
   * The number of refreshes of the declaring scope counted when the instance was suspended (see
   * {@link HeldInstances}), -1 while it is not.
   */
  private suspendedAt = -1;

  /**
   * @param owner - The scope declaring the template.
   * @param instance - The instance.
   */
  constructor(private readonly owner: _Context, private readonly instance: _Context) { }

  /**
   * Takes the instance out of the ones the declaring scope holds and refreshes.
   */
  suspend(): void {
    if (this.suspendedAt === -1) {
      const held = heldInstances.get(this.owner)!;
      held.changes ??= new Map();
      this.suspendedAt = held.refreshes;
      held.instances.splice(held.instances.indexOf(this.instance), 1);
    }
  }

  /**
   * Gives the instance back to the declaring scope, and refreshes it with the variables changed meanwhile.
   */
  resume(): void {
    if (this.suspendedAt === -1) {
      return;
    }

    const held = heldInstances.get(this.owner)!;
    const missed = new Array<number>();
    held.changes!.forEach((at, id) => {
      if (at > this.suspendedAt) {
        missed.push(id);
      }
    });
    held.instances.push(this.instance);
    this.suspendedAt = -1;
    if (missed.length) {
      refresh(this.instance, missed);
    }
  }

  /**
   * Unregisters the instance from the scope declaring its template.
   */
  dispose(): void {
    const held = heldInstances.get(this.owner)!;
    if (this.suspendedAt === -1) {
      held.instances.splice(held.instances.indexOf(this.instance), 1);
    }

    // The changes are kept for the other instances suspended, of which nothing holds a list
    if (!held.instances.length && !held.changes) {
      heldInstances.delete(this.owner);
    }

    heldCount--;
  }
}
