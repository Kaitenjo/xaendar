import { membersOf, readActiveElement } from '@xaendar/internals/dom';
import { untracked } from '@xaendar/reactivity';
import { _SSR_MARKERS, COMPONENT, CONTENT, HEADER, KEYS, LAYOUT, MAX_BLOCK_RENDERS, PARENT_NODE, POSITION } from '../../costants';
import { _bindSite } from '../../signals/binding/binding';
import type { _Context } from '../../types/context.type';
import type { ForConfig } from '../../types/for-config.type';
import type { InlineBranch } from '../../types/inline-branch.type';
import type { IterationVariable } from '../../types/iteration-variable.type';
import type { IterationVariables } from '../../types/iteration-variables.type';
import type { NodeBlock } from '../../types/node-block.type';
import type { NodeStrategy } from '../../types/node-strategy.type';
import { blockAnchor, blockParent, clear, clearAbandoned, clearedMeanwhile, containerSlot, endBlockRender, forEachChild, forEachInline, getNodeStrategy, isLeaving, nextStaying, nodesEnd, refresh, startBlockRender, update } from '../context/context.util';
import { DEV_MODE } from '../dev-mode/dev-mode.util';
import { _forItems } from '../for-items/for-items.util';
import { _moveNode, _removeNode } from '../node-removal/node-removal.util';
import { _creatingRow } from '../portable/portable.util';
import { _rowsObserver } from '../rows-observer/rows-observer.util';

/**
 * The block a `@for` opened, read by its first run, which adopts the items of the server (see `renderItems`).
 *
 * N.B. Deliberate, to save memory: the first run is synchronous, inside `_for`, so the block travels through a variable
 * of the module, set by `_for` and read at once, instead of the state of the `@for`: what it says of the server is read
 * only by the first run, and its anchor is kept in the container. Do not keep the block.
 */
let openedBlock: NodeBlock | null = null;

/**
 * The rows and the keys of a `@for` whose `@empty` is shown, read by its next run as the ones of the previous run.
 *
 * N.B. Deliberate, to save memory: shared frozen empty arrays, only read, instead of the arrays a run would create to
 * stand for no rows. Do not write them.
 */
const NO_ROWS: readonly _Context[] = /* @__PURE__ */ Object.freeze([]);
const NO_KEYS: ReadonlyArray<string | number> = /* @__PURE__ */ Object.freeze([]);

/**
 * What {@link matchRows} writes in place of the next row of the key of a row an item reuses.
 */
const MATCHED = -2;

/**
 * The first node, in DOM order, of the item whose bounds {@link findItemBounds} found last, `null` when it renders none.
 *
 * N.B. Deliberate, to save memory: rendering is synchronous, so the bounds of an item travel through two variables of
 * the module, read right after they are found, instead of an array of the nodes of the item, allocated for every item
 * at every run, or an object holding the two nodes. Do not collect the nodes into an array again.
 *
 * N.B. Deliberate: {@link updateItems} sets both back to `null` once its loop has read them. A node left there would
 * keep alive, until another `@for` runs again, the whole DOM tree of its component, even once destroyed. Exported only
 * so that the specs can check it: it is not part of the API of the package.
 */
export let firstNode: Node | null = null;

/**
 * The last node, in DOM order, of the item whose bounds {@link findItemBounds} found last, `null` when it renders none
 * (see {@link firstNode}).
 */
export let lastNode: Node | null = null;

/**
 * Reactively iterates over a list of items. Items are matched across re-runs
 * by the key produced by the track expression of the `@for`:
 * - a key that stays keeps its context and its whole subtree (state, subscriptions, pending requests), whatever its
 *   new index: only its DOM nodes move, and the item and `$index`/`$first`/`$last`/`$even`/`$odd`, where the body reads
 *   them, are updated in place (see {@link updateIterationVariables});
 * - a key that is gone has its context destroyed;
 * - a new key has its context created.
 *
 * The items and their keys are read by a binding (see `_bindSite`): the `@for` runs again whenever a signal, or a
 * variable of the template, they read changes.
 *
 * The items are an array, a number or any other iterable but a string (see `_forItems`). While there are none, the
 * content of the `@empty` following the `@for` is rendered, if any: its scope is in the container in place of the rows,
 * and its keys are `null`, so that the container is read as the one of a block holding a single scope.
 *
 * The first run renders the items in order, getting their nodes with the strategy of the context: in the hydration of a
 * component, the items the server rendered are adopted when it rendered the same keys in the same order, otherwise
 * the block is emptied, with a warning, and the items created. Every later run reads the strategy of the context again:
 * once the hydration ends, the one creating the nodes.
 *
 * @param parentNode - The parent HTML element the items are rendered into.
 * @param parentContext - The context owning the items.
 * @param referenceNode - The node to insert the items before, `null` to append them.
 * @param config - The `@for`, a constant of the module of the template: its items and their keys, functions of the
 *   module called with the component and the context, the function rendering an item, the variables the body reads and
 *   the variables of the template the items and their keys read (see `ForConfig`).
 */
export function _for(parentNode: HTMLElement, parentContext: _Context, referenceNode: Comment | null, config: ForConfig): void {
  const block = getNodeStrategy(parentContext).block(parentContext, parentNode, referenceNode, 'for', _SSR_MARKERS.for, config.last, config.slot);
  parentContext[containerSlot(parentContext, config.container) + POSITION] = block.anchor ?? parentNode;
  openedBlock = block;
  try {
    _bindSite(parentContext, config, undefined, _runFor);
  } finally {
    openedBlock = null;
  }
}

/**
 * Reads the items of a `@for` and their keys, then renders them: the callback of the binding of {@link _for}, shared by
 * every `@for`, which the compiler names in the binding. Only the items and the track expression are tracked. The rows
 * and their keys live in the container of the `@for` (see `CONTAINER_SLOTS`), empty until the first run.
 *
 * @param context - The context holding the `@for`.
 * @param _target - Unused: the `@for` keeps its state in its container.
 * @param config - The `@for`.
 */
export function _runFor(context: _Context, _target: unknown, config: ForConfig): void {
  const component = context[COMPONENT];
  const container = containerSlot(context, config.container);
  let value = config.items.call(component, context);
  let items = _forItems(value);
  for (let renders = 1; ; renders++) {
    const newKeys = readKeys(config, context, items);
    const rendered = items;
    untracked(() => context[container + CONTENT] ? updateItems(context, config, container, rendered, newKeys) : renderItems(context, config, container, rendered, newKeys));
    if (clearedMeanwhile(context, container)) {
      return;
    }

    /*
      A row created or updated may write what the items read (an input of its component, an `onInit`): the effect
      running is not notified of a write made during its own run, so they are read again, tracked, after each render.
      The same value is not iterated again: an iterator held by a signal gives its items once
    */
    const again = config.items.call(component, context);
    if (Object.is(again, value)) {
      return;
    }

    value = again;
    items = _forItems(again);
    if (sameItems(rendered, items)) {
      return;
    }

    /*
      Items built at each read (a method returning new objects) differ from the ones rendered though nothing changed: they
      differ from the ones of another read as well. Their keys tell then whether there is something to render, or, without
      `track`, the items being their own keys, their number: without this check such a @for would render until it throws
    */
    const keyedByItems = sameItems(rendered, newKeys);
    const readsAsRendered = keyedByItems ? items.length === rendered.length : sameItems(newKeys, readKeys(config, context, items));
    if (readsAsRendered && !sameItems(items, _forItems(untracked(() => config.items.call(component, context))))) {
      return;
    }

    if (renders === MAX_BLOCK_RENDERS) {
      throw new Error(DEV_MODE ? `A @for rendered ${MAX_BLOCK_RENDERS} times in a row: its rows keep changing its items${keyedByItems && typeof rendered[0] === 'object' ? '. Without `track`, an item written again as another object is a new row: track a key it keeps' : ''}` : '@for: endless renders');
    }
  }
}

/**
 * Reads the key of each item. The track expression reads the item, the index and the implicit variables as the body does:
 * as values.
 *
 * @param config - The `@for`.
 * @param context - The context holding it.
 * @param items - The items.
 * @returns The keys.
 */
function readKeys(config: ForConfig, context: _Context, items: readonly unknown[]): Array<string | number> {
  const count = items.length;
  const keys = new Array<string | number>(count);
  for (let i = 0; i < count; i++) {
    keys[i] = config.track.call(context[COMPONENT], context, items[i], i, i === 0, i === count - 1, i % 2 === 0, i % 2 !== 0, count);
  }

  return keys;
}

/**
 * Tells whether the items of a `@for` read again hold the ones it rendered, in the same order: an expression creating
 * an array at each call (a `filter`, a `Set`) gives the same items in another array.
 *
 * @param rendered - The items rendered.
 * @param items - The items read again.
 * @returns `true` when both hold the same items.
 */
function sameItems(rendered: readonly unknown[], items: readonly unknown[]): boolean {
  if (rendered.length !== items.length) {
    return false;
  }

  for (let i = 0; i < items.length; i++) {
    if (!Object.is(rendered[i], items[i])) {
      return false;
    }
  }

  return true;
}

/**
 * Renders the items of the first run, run synchronously by {@link _for}, in order before the anchor, getting their nodes
 * with the strategy of the context: in a hydration, they are adopted when the server rendered the same keys. Without
 * items, the content of the `@empty` is rendered instead, if any, adopted in a hydration when the server rendered no item
 * either.
 *
 * @param context - The context holding the `@for`.
 * @param config - The `@for`.
 * @param container - The first slot of the container of the `@for`.
 * @param items - The items.
 * @param newKeys - The key of each item.
 */
function renderItems(context: _Context, config: ForConfig, container: number, items: unknown[], newKeys: Array<string | number>): void {
  const block = openedBlock!;
  openedBlock = null;
  const parentNode = blockParent(context[container + POSITION] as Node) as HTMLElement;
  const nodeStrategy = getNodeStrategy(context);
  renderContent(context, config, container, parentNode, items, newKeys, block.anchor, nodeStrategy.adoptItems(parentNode, block, newKeys));
  nodeStrategy.close(parentNode, block);
}

/**
 * Renders everything a `@for` holding nothing shows, and fills its container: a row per item, in order, as the nodes of
 * the template come (a `<select>` chooses the first `<option>` it receives), or the content of the `@empty`, if any,
 * when there are no items.
 *
 * @param context - The context holding the `@for`.
 * @param config - The `@for`.
 * @param container - The first slot of the container of the `@for`.
 * @param parentNode - The node the `@for` is rendered into.
 * @param items - The items.
 * @param newKeys - The key of each item.
 * @param anchor - The anchor of the `@for`, `null` for the last block of its parent.
 * @param nodeStrategy - The strategy the content gets its nodes with.
 * @throws The error of the render of a row, the ones before it cleared, or of the `@empty`, cleared too.
 */
function renderContent(context: _Context, config: ForConfig, container: number, parentNode: HTMLElement, items: unknown[], newKeys: Array<string | number>, anchor: Comment | null, nodeStrategy: NodeStrategy): void {
  if (!items.length && config.empty) {
    context[container + CONTENT] = renderEmpty(config.empty, parentNode, context, anchor, nodeStrategy);
    context[container + KEYS] = null;
    return;
  }

  const rows = new Array<_Context>(items.length);
  // In development, the directives at the top of a row check it as it renders, before the container holds it
  const outer = DEV_MODE ? _creatingRow(parentNode) : null;
  let rendered = 0;
  try {
    for (; rendered < items.length; rendered++) {
      rows[rendered] = renderRow(config, parentNode, context, items, rendered, anchor, nodeStrategy);
    }
  } catch (error) {
    // The rows rendered before the one throwing, which the container does not hold, are cleared as it is
    for (let i = 0; i < rendered; i++) {
      clearAbandoned(rows[i]);
    }

    throw error;
  } finally {
    if (DEV_MODE) {
      _creatingRow(outer);
    }
  }

  context[container + CONTENT] = rows;
  context[container + KEYS] = newKeys;
}

/**
 * Renders the items of a later run, reusing the rows of the keys that survive: their variables are updated, which
 * refreshes the bindings reading them, and their nodes moved, read once refreshed, since a block at the top of the body
 * may render other nodes. The rows of the keys gone are destroyed first, the ones of the new keys created.
 *
 * The nodes of a row destroyed registered with `onLeave` stay in the DOM while they leave, but no longer count: the rows
 * kept are placed, and the new ones inserted, as if they were gone. A key coming back meanwhile gets a new row.
 *
 * The rows kept are moved as few times as possible: when their order changed, the longest run of them still in their
 * previous order stays where it is (see {@link stayingRows}), and only the others move, so that swapping two rows moves
 * two of them, not every row between them. One of that run code brought elsewhere among the others, as a library sorting
 * the list does, moves too (see {@link precedes}). Where the browser has no `moveBefore`, the row holding the focus is one of
 * those staying (see {@link focusedRow}).
 *
 * When no row is kept, the ones of the new items are rendered in order, as in the first run (see
 * {@link replaceContent}). The content of the `@empty`, while it is shown, is destroyed once there are items, and
 * rendered again, before the anchor, once there are none: it stays as it is while there are none.
 *
 * @param parentContext - The context holding the `@for`.
 * @param config - The `@for`.
 * @param container - The first slot of the container of the `@for`, already rendered.
 * @param items - The items.
 * @param newKeys - The key of each item.
 */
function updateItems(parentContext: _Context, config: ForConfig, container: number, items: unknown[], newKeys: Array<string | number>): void {
  const position = parentContext[container + POSITION] as Node;
  const parentNode = blockParent(position) as HTMLElement;
  const { variables } = config;
  const shownKeys = parentContext[container + KEYS] as Array<string | number> | null;
  const observer = _rowsObserver(parentNode);
  // Told while every row is still where it was: the same keys destroy, create and move none
  if (observer && !(shownKeys && sameItems(shownKeys, newKeys))) {
    observer.rowsChange(false);
  }

  // The @empty shown: its scope is in place of the rows
  if (!shownKeys) {
    if (!items.length) {
      return;
    }

    clear(parentContext[container + CONTENT] as _Context, true, parentContext);
  }

  const oldRows = shownKeys ? parentContext[container + CONTENT] as _Context[] : NO_ROWS;
  const oldKeys = shownKeys ?? NO_KEYS;
  const sources = matchRows(parentContext, oldRows, oldKeys, newKeys);
  // Still increasing, the rows kept are in order; still -1, there are none
  let previous = -1;
  let ordered = true;
  for (let i = 0; i < sources.length; i++) {
    const source = sources[i];
    if (source !== -1) {
      ordered &&= source > previous;
      previous = source;
    }
  }

  if (previous === -1) {
    replaceContent(parentContext, config, container, parentNode, items, newKeys, blockAnchor(position));
    return;
  }

  const staying = ordered ? null : stayingRows(sources, focusedRow(parentNode, sources, oldRows));
  const rows = new Array<_Context>(items.length);
  let nextReference: Node | null = blockAnchor(position);

  for (let i = items.length - 1; i >= 0; i--) {
    const source = sources[i];
    let row: _Context;
    // Read before the row moves: the code the browser runs meanwhile may update another `@for`, which sets `firstNode`
    let first: Node | null;

    if (source !== -1) {
      const existing = oldRows[source];
      if (variables) {
        updateIterationVariables(existing, variables, items, i);
      }

      findItemBounds(parentNode, existing);
      if (putBack(parentNode, existing, firstNode ?? nextReference)) {
        findItemBounds(parentNode, existing);
      }

      first = firstNode;
      // The rows leaving (see `onLeave`) are no longer part of the @for: a row followed by them is in place
      if (lastNode && nextStaying(membersOf(lastNode).nextSibling) !== nextReference && !(staying?.[i] && precedes(lastNode, nextReference))) {
        moveItem(parentNode, first!, lastNode, nextReference);
      }

      row = existing;
    } else {
      // The nodes the row inserts go between the ones before the reference and the reference
      const before = nextReference ? membersOf(nextReference).previousSibling : membersOf(parentNode).lastChild;
      const outer = DEV_MODE ? _creatingRow(parentNode) : null;
      try {
        row = renderRow(config, parentNode, parentContext, items, i, nextReference, getNodeStrategy(parentContext));
      } catch (error) {
        abandonUpdate(parentContext, container, parentNode, before, nextReference, rows, i, sources, oldRows);
        throw error;
      } finally {
        if (DEV_MODE) {
          _creatingRow(outer);
        }
      }

      findItemBounds(parentNode, row);
      first = firstNode;
    }

    rows[i] = row;
    nextReference = first ?? nextReference;
  }

  // The bounds are read: they must not keep the nodes of the last item alive (see firstNode)
  firstNode = null;
  lastNode = null;
  parentContext[container + CONTENT] = rows;
  parentContext[container + KEYS] = newKeys;
}

/**
 * Finds the row of the previous run each item reuses, by key, and destroys the ones no item does.
 *
 * The keys equal at the start and at the end of both lists are matched by position; only the rows between them are
 * matched by key. A key repeated in the items has a row per occurrence: between the rows matched by position, its
 * occurrences reuse the rows of the key in order, and the rows beyond their count are destroyed.
 *
 * N.B. Deliberate, to save memory: most updates change a few rows next to each other (one added, one removed, new items
 * under the same keys), so no `Map` holds the whole list at each of them: the one of a run holds the rows between those
 * matched by position alone, only when there are both rows and items there, and is dropped with it, and the container
 * keeps the new rows and keys, arrays of their exact length. Do not keep a `Map` in the container between two runs, nor
 * build the arrays with `push`.
 *
 * @param parentContext - The context holding the `@for`.
 * @param oldRows - The rows of the previous run.
 * @param oldKeys - Their keys.
 * @param newKeys - The key of each item.
 * @returns For each item, the index of its row among the previous ones, -1 for a new one.
 */
function matchRows(parentContext: _Context, oldRows: readonly _Context[], oldKeys: ReadonlyArray<string | number>, newKeys: ReadonlyArray<string | number>): Int32Array {
  const sources = new Int32Array(newKeys.length).fill(-1);
  let start = 0;
  let oldEnd = oldKeys.length;
  let newEnd = newKeys.length;
  while (start < oldEnd && start < newEnd && oldKeys[start] === newKeys[start]) {
    sources[start] = start++;
  }

  while (start < oldEnd && start < newEnd && oldKeys[oldEnd - 1] === newKeys[newEnd - 1]) {
    sources[--newEnd] = --oldEnd;
  }

  // For each row between them, the index of the next one with its key, -1 for the last one, MATCHED once it is reused
  let following: Int32Array | null = null;
  if (start < oldEnd && start < newEnd) {
    following = new Int32Array(oldEnd - start);
    // The first row of each key no item reuses yet
    const firsts = new Map<string | number, number>();
    for (let i = oldEnd - 1; i >= start; i--) {
      following[i - start] = firsts.get(oldKeys[i]) ?? -1;
      firsts.set(oldKeys[i], i);
    }

    for (let i = start; i < newEnd; i++) {
      const source = firsts.get(newKeys[i]) ?? -1;
      if (source !== -1) {
        sources[i] = source;
        firsts.set(newKeys[i], following[source - start]);
        following[source - start] = MATCHED;
      }
    }
  }

  for (let i = start; i < oldEnd; i++) {
    if (following?.[i - start] !== MATCHED) {
      clear(oldRows[i], true, parentContext);
    }
  }

  return sources;
}

/**
 * Renders the row of an item. A row whose render throws halfway is cleared, its nodes removed (see `startBlockRender`),
 * since the container holds a row only once rendered.
 *
 * @param config - The `@for`.
 * @param parentNode - The node the `@for` is rendered into.
 * @param parentContext - The context holding the `@for`.
 * @param items - The items.
 * @param index - The index of the item.
 * @param reference - The node the row is rendered before, `null` to append it.
 * @param nodeStrategy - The strategy the row gets its nodes with.
 * @returns The scope of the row.
 * @throws The error of the render of the row.
 */
function renderRow(config: ForConfig, parentNode: HTMLElement, parentContext: _Context, items: unknown[], index: number, reference: Node | null, nodeStrategy: NodeStrategy): _Context {
  const outer = startBlockRender();
  let row: _Context;
  try {
    row = config.block(parentNode, parentContext, items, index, reference, nodeStrategy);
  } catch (error) {
    endBlockRender(outer, true);
    throw error;
  }

  endBlockRender(outer, false);
  return row;
}

/**
 * Renders the content of the `@empty`. One whose render throws halfway is cleared, its nodes removed (see
 * `startBlockRender`), as a row is: the container holds it only once rendered.
 *
 * @param empty - The content of the `@empty`.
 * @param parentNode - The node the `@for` is rendered into.
 * @param parentContext - The context holding the `@for`.
 * @param reference - The node the content is rendered before, `null` to append it.
 * @param nodeStrategy - The strategy the content gets its nodes with.
 * @returns The scope of the content.
 * @throws The error of the render of the content.
 */
function renderEmpty(empty: NonNullable<ForConfig['empty']>, parentNode: HTMLElement, parentContext: _Context, reference: Node | null, nodeStrategy: NodeStrategy): _Context {
  const outer = startBlockRender();
  let content: _Context;
  try {
    content = empty(parentNode, parentContext, reference, nodeStrategy);
  } catch (error) {
    endBlockRender(outer, true);
    throw error;
  }

  endBlockRender(outer, false);
  return content;
}

/**
 * Ends an update whose new row threw (see {@link updateItems}): the nodes the row rendered are removed, and every row
 * still alive is destroyed, the ones placed by the update and the ones it had not reached yet, so that the `@for` shows
 * no row until its next run renders the items again, instead of keeping rows destroyed as live ones and the rows created
 * out of its container.
 *
 * @param parentContext - The context holding the `@for`.
 * @param container - The first slot of the container of the `@for`.
 * @param parentNode - The node the `@for` is rendered into.
 * @param before - The node before the ones the row rendered, `null` when they come first in their parent.
 * @param reference - The node the row was rendered before, `null` for the end of its parent.
 * @param rows - The rows of the update, placed from the last item to the one after the row.
 * @param index - The index of the item of the row.
 * @param sources - The index of the previous row of each item, -1 for a new one.
 * @param oldRows - The rows of the previous run.
 */
function abandonUpdate(parentContext: _Context, container: number, parentNode: HTMLElement, before: ChildNode | null, reference: Node | null, rows: readonly _Context[], index: number, sources: Int32Array, oldRows: readonly _Context[]): void {
  firstNode = null;
  lastNode = null;
  removeBetween(parentNode, before, reference);
  for (let i = 0; i < sources.length; i++) {
    const row = i > index ? rows[i] : sources[i] !== -1 ? oldRows[sources[i]] : undefined;
    if (row) {
      clear(row, true, parentContext);
    }
  }

  parentContext[container + CONTENT] = NO_ROWS;
  parentContext[container + KEYS] = NO_KEYS;
}

/**
 * Renders everything a `@for` shows in a later run keeping no row, once the ones there were are destroyed: the rows of
 * the items, or the `@empty` (see {@link renderContent}). Until they are rendered, the `@for` shows no row: when the
 * render throws, the `@for` stays so, the nodes rendered meanwhile removed, and its next run renders its items again,
 * instead of reading rows destroyed, or the rows in place of the scope of the `@empty` (or the reverse), at every later run.
 *
 * @param parentContext - The context holding the `@for`.
 * @param config - The `@for`.
 * @param container - The first slot of the container of the `@for`.
 * @param parentNode - The node the `@for` is rendered into.
 * @param items - The items.
 * @param newKeys - The key of each item.
 * @param anchor - The anchor of the `@for`, `null` for the last block of its parent.
 * @throws The error of the render.
 */
function replaceContent(parentContext: _Context, config: ForConfig, container: number, parentNode: HTMLElement, items: unknown[], newKeys: Array<string | number>, anchor: Comment | null): void {
  parentContext[container + CONTENT] = NO_ROWS;
  parentContext[container + KEYS] = NO_KEYS;
  // The content is inserted before the anchor, after what is there now: the rows still leaving, if any
  const before = anchor ? anchor.previousSibling : membersOf(parentNode).lastChild;
  try {
    renderContent(parentContext, config, container, parentNode, items, newKeys, anchor, getNodeStrategy(parentContext));
  } catch (error) {
    removeBetween(parentNode, before, anchor);
    throw error;
  }
}

/**
 * Removes the nodes a render throwing left between the node it started after and the one it renders before, the ones no
 * scope tracks yet included.
 *
 * @param parentNode - The node they are children of.
 * @param before - The node before them, `null` when they come first in their parent.
 * @param reference - The node after them, `null` for the end of their parent.
 */
function removeBetween(parentNode: HTMLElement, before: ChildNode | null, reference: Node | null): void {
  for (let node = nodeAfter(parentNode, before); node && node !== reference; node = nodeAfter(parentNode, before)) {
    _removeNode(parentNode, node);
  }
}

/**
 * Gives the node following another one among the children of a node.
 *
 * @param parentNode - The node.
 * @param before - The other one, `null` for the first child.
 * @returns The node, `null` when there is none.
 */
function nodeAfter(parentNode: HTMLElement, before: ChildNode | null): ChildNode | null {
  return before ? membersOf(before).nextSibling : membersOf(parentNode).firstChild;
}

/**
 * Finds the item whose row holds the focus, where the browser has no `moveBefore`: `insertBefore` would take the focus
 * away from the field the user is typing in, so the other rows move around the row holding it.
 *
 * @param parentNode - The node the rows are rendered into.
 * @param sources - The previous index of the row of each item, -1 for a new item.
 * @param oldRows - The rows of the previous run.
 * @returns The index of the item, -1 when no row holds the focus, or the browser has `moveBefore`, which keeps it.
 */
function focusedRow(parentNode: HTMLElement, sources: Int32Array, oldRows: readonly _Context[]): number {
  const parent = membersOf(parentNode);
  const focused = typeof parent.moveBefore === 'function' ? null : readActiveElement(parent.getRootNode());
  if (focused && parent.contains(focused)) {
    for (let i = 0; i < sources.length; i++) {
      if (sources[i] !== -1) {
        findItemBounds(parentNode, oldRows[sources[i]]);
        for (let node = firstNode; node; node = node === lastNode ? null : membersOf(node).nextSibling) {
          if (membersOf(node).contains(focused)) {
            return i;
          }
        }
      }
    }
  }

  return -1;
}

/**
 * Finds the rows kept that stay where they are when the order of the rows changed: the longest run of them, in the new
 * order, whose previous indexes increase, so that only the others move around them.
 *
 * The run is searched from the last item: between runs equally long, the one whose rows came later in the previous order
 * stays, as the rows are placed from the last one: with `[c, a]` from `[a, b, c]`, `c` stays and `a` moves after it.
 *
 * @param sources - The previous index of the row of each item, -1 for a new item.
 * @param held - The index of an item whose row has to stay, -1 for none (see {@link focusedRow}): the run is searched
 *   among the rows that keep their side of it.
 * @returns For each item, 1 if its row stays where it is.
 */
function stayingRows(sources: Int32Array, held: number): Uint8Array {
  if (held !== -1) {
    sources = sources.map((source, i) => i < held === source < sources[held] ? source : -1);
  }

  // For each length of a run, the item ending the best run of that length, the one whose previous index is the highest
  const ends = new Int32Array(sources.length);
  // For each item, the item following it in its run, -1 for the last one
  const following = new Int32Array(sources.length);
  let length = 0;
  for (let i = sources.length - 1; i >= 0; i--) {
    const source = sources[i];
    if (source === -1) {
      continue;
    }

    // Read from the end, the previous indexes of a run decrease: the item extends the longest run ending higher than it
    let low = 0;
    let high = length;
    while (low < high) {
      const middle = (low + high) >> 1;
      sources[ends[middle]] < source ? high = middle : low = middle + 1;
    }

    following[i] = low ? ends[low - 1] : -1;
    ends[low] = i;
    if (low === length) {
      length++;
    }
  }

  const staying = new Uint8Array(sources.length);
  for (let i = ends[length - 1]; i !== -1; i = following[i]) {
    staying[i] = 1;
  }

  return staying;
}

/**
 * Tells whether a node comes before another one of the same parent, in DOM order.
 *
 * @param node - The node.
 * @param reference - The other one, `null` for the end of the parent.
 * @returns `true` when it does.
 */
function precedes(node: Node, reference: Node | null): boolean {
  return !reference || (membersOf(node).compareDocumentPosition(reference) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
}

/**
 * Finds the first and the last node, in DOM order, an item renders directly into `parentNode` (see {@link firstNode}
 * and {@link lastNode}), among the ones still there: not only the ones owned by its context, but also the ones owned by
 * its descendant contexts (e.g. the content of a nested `@if`/`@for`, which lives before its anchor). An item always
 * occupies a contiguous range of `parentNode`, so its nodes are the ones going from the first to the last of them.
 *
 * @param parentNode - The element the item is rendered into.
 * @param context - The context of the item.
 */
function findItemBounds(parentNode: Node, context: _Context): void {
  firstNode = null;
  lastNode = null;
  collectBounds(context, parentNode);
}

/**
 * Widens the bounds of an item (see {@link findItemBounds}) to the nodes owned by `context` and by its descendants that
 * are rendered into `parentNode`. Since all the nodes of a context are rendered into the same element, a context whose
 * nodes are rendered elsewhere (e.g. the children of an element) is skipped along with its descendants: their nodes are
 * moved together with the element containing them.
 *
 * @param context - The context to read the nodes of.
 * @param parentNode - The element the nodes have to be rendered into.
 */
function collectBounds(context: _Context, parentNode: Node): void {
  // The nodes of a context are all inserted into the same node
  if (context[PARENT_NODE] !== null && context[PARENT_NODE] !== parentNode) {
    return;
  }

  for (let i = context[LAYOUT].nodes; i < nodesEnd(context); i++) {
    const node = context[i] as Node | null | undefined;
    // A node code took out of a block of the item stays out, as it does without the @for
    if (node && membersOf(node).parentNode === parentNode) {
      widenBounds(node);
    }
  }

  forEachInline(context, collectInlineBounds, parentNode);
  forEachChild(context, collectBounds, parentNode);
}

/**
 * Widens the bounds of an item (see {@link findItemBounds}) to the nodes of a branch rendered inline into one of its
 * scopes (see `InlineBranch`) that are rendered into `parentNode`: the ones of a block at the top of the scope.
 *
 * @param context - The scope the branch is rendered into.
 * @param branch - The branch.
 * @param parentNode - The element the nodes have to be rendered into.
 */
function collectInlineBounds(context: _Context, branch: InlineBranch, parentNode: Node): void {
  const { base, nodes } = branch;
  for (let i = 0; i < nodes.length; i++) {
    const node = context[base + nodes[i]] as Node | null | undefined;
    if (node && membersOf(node).parentNode === parentNode) {
      widenBounds(node);
    }
  }
}

/**
 * Widens the bounds of an item (see {@link findItemBounds}) to a node.
 *
 * @param node - The node.
 */
function widenBounds(node: Node): void {
  if (!firstNode) {
    firstNode = lastNode = node;
  } else if (membersOf(node).compareDocumentPosition(firstNode) & Node.DOCUMENT_POSITION_FOLLOWING) {
    firstNode = node;
  } else if (membersOf(node).compareDocumentPosition(lastNode!) & Node.DOCUMENT_POSITION_PRECEDING) {
    lastNode = node;
  }
}

/**
 * Puts back the nodes at the top of a row that code took out of it with the DOM APIs, since the list still has its item:
 * the row shows again what it renders, in every browser, its components resumed. The nodes of the blocks inside the row
 * are left to them.
 *
 * Each node goes right after the one before it in the scope of the row, whose nodes are in the order of the template:
 * what a block between them renders is before the comment of the block, one of them.
 *
 * @param parentNode - The element the row is rendered into.
 * @param row - The scope of the row.
 * @param reference - The node to insert the first one before: the first node of the row still there, or the one after
 *   the row, `null` for the end.
 * @returns `true` when a node was put back.
 */
function putBack(parentNode: Element, row: _Context, reference: Node | null): boolean {
  let found = false;
  for (let i = row[LAYOUT].nodes; i < nodesEnd(row); i++) {
    const node = row[i] as Node | null | undefined;
    if (node) {
      const members = membersOf(node);
      if (members.parentNode !== parentNode) {
        _moveNode(parentNode, node, reference);
        found = true;
      }

      reference = members.nextSibling;
    }
  }

  return found;
}

/**
 * Moves the nodes of an item, from its first to its last one, before a node, keeping their order: from the last one
 * back, each one before the one moved after it. A node leaving the DOM between them (see `onLeave`), which belonged to a
 * block of the item, is no longer part of it: it stays where it is.
 *
 * The components of the row keep their render, their state and their effects in every browser (see `_moveNode`). What
 * the browser itself keeps with `moveBefore` (the focus, the scroll position of the elements inside, an open popover, a
 * running CSS animation or transition, the page of an `<iframe>`), `insertBefore` loses, in the browsers without
 * `moveBefore`.
 *
 * @param parentNode - The element the item is rendered into.
 * @param first - The first node of the item.
 * @param last - The last node of the item.
 * @param reference - The node to move the item before, `null` to move it to the end.
 */
function moveItem(parentNode: Element, first: Node, last: Node, reference: Node | null): void {
  let node = last;
  let previous = membersOf(node).previousSibling;
  _moveNode(parentNode, node, reference);
  while (node !== first) {
    const moved: Node = previous!;
    previous = membersOf(moved).previousSibling;
    if (!isLeaving(moved)) {
      _moveNode(parentNode, moved, node);
      node = moved;
    }
  }
}

/**
 * Declares in the context of the body of an item of a `@for` the variables the body reads: the item and
 * `$index`/`$first`/`$last`/`$even`/`$odd`, as values. When a row is reused, for an item moved to a different
 * position in the array or for a new item with the same key, `_for` writes the new values into the context in place
 * and refreshes it (see {@link updateIterationVariables}), instead of recreating the item's template output: the
 * bindings reading the variables run again, everything else in the item's subtree (state, subscriptions, pending
 * requests) is left completely untouched.
 *
 * Only the variables the body reads are declared, in the slots following the header of the context, in the order of
 * `used`: the compiled code does not call it for a body reading none.
 *
 * @param context - The context of the body of the item, which the variables are declared in.
 * @param items - The full array being iterated.
 * @param index - The current iteration index.
 * @param variables - The variables to declare, declared once for the `@for` by the compiled code, and given to `_for`
 *   too.
 */
export function _iterationVariables(context: _Context, items: unknown[], index: number, variables: IterationVariables): void {
  const { used } = variables;
  for (let i = 0; i < used.length; i++) {
    context[HEADER + i] = iterationValue(used[i], items, index);
  }
}

/**
 * Writes into the context of an item reused by a later run of a `@for` the values of its new position, then refreshes
 * it with the identifiers of the variables that changed, if any (see `refresh`).
 *
 * N.B. Deliberate, to save memory: a single function of the module, given the context of the item and the variables of
 * the `@for`, instead of an `update` closure created by {@link _iterationVariables} for each item, capturing its
 * variables, which cost a function and its context per item. Do not move it back into a closure per item.
 *
 * @param context - The context of the item.
 * @param variables - The variables the body reads.
 * @param items - The full array being iterated.
 * @param index - The new index of the item.
 */
function updateIterationVariables(context: _Context, { used, ids }: IterationVariables, items: unknown[], index: number): void {
  let changed: number[] | null = null;
  for (let i = 0; i < used.length; i++) {
    if (update(context, HEADER + i, iterationValue(used[i], items, index))) {
      changed ? changed.push(ids[i]) : changed = [ids[i]];
    }
  }

  if (changed) {
    refresh(context, changed);
  }
}

/**
 * Computes the value of a variable of a `@for` for an item.
 *
 * @param variable - The variable.
 * @param items - The full array being iterated.
 * @param index - The index of the item.
 * @returns The item for `item`, its index for `$index`, whether it is the first, the last, at an even or an odd index
 *   for `$first`, `$last`, `$even` and `$odd`, and the number of the items for `$count`.
 */
function iterationValue(variable: IterationVariable, items: unknown[], index: number): unknown {
  switch (variable) {
    case 'item':
      return items[index];
    case '$index':
      return index;
    case '$first':
      return index === 0;
    case '$last':
      return index === items.length - 1;
    case '$even':
      return index % 2 === 0;
    case '$odd':
      return index % 2 !== 0;
    default:
      return items.length;
  }
}
