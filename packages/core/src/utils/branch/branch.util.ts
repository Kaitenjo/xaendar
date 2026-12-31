import type { _EffectCallback as EffectCallback } from '@xaendar/reactivity';
import { BRANCH, CONTENT, POSITION } from '../../costants';
import { _bindSite } from '../../signals/binding/binding';
import type { BindingSite } from '../../types/binding-site.type';
import type { BlockPosition } from '../../types/block-position.type';
import type { _Context } from '../../types/context.type';
import type { Branch } from '../../types/if/branch.type';
import type { Branches } from '../../types/if/branches.type';
import type { InlineBranch } from '../../types/inline-branch.type';
import type { NodeBlock } from '../../types/node-block.type';
import type { NodeStrategy } from '../../types/node-strategy.type';
import { blockAnchor, blockParent, clear, clearedMeanwhile, clearInline, containerSlot, endBlockRender, getNodeStrategy, renderInline, startBlockRender } from '../context/context.util';
import { CREATE_NODES } from '../create-nodes/create-nodes.util';
import { isInTryScope } from '../try-scope/try-scope.util';

/**
 * The block an `@if`, a `@switch`, an `@await` or a `@render` of an expression opened, read by its first run, which
 * adopts the nodes of the server (see {@link takeOpenedBlock}).
 *
 * N.B. Deliberate, to save memory: the first run is synchronous, inside {@link openBlock}, so the block travels through a
 * variable of the module, set by `openBlock` and read at once, instead of the state of the block: what it says of the
 * server (the detail of its marker) is read only by the first run, and its anchor is kept in the container. Do not keep
 * the block.
 */
let openedBlock: NodeBlock | null = null;

/**
 * Opens a block rendering one of its branches at a time (an `@if`, a `@switch`, an `@await`), or the template an
 * expression gives (a `@render`): gets its nodes with the strategy of the context (adopting, in a hydration, the ones of
 * the server between its markers), prepares its container, `-1` in its branch until the first run, and runs its binding,
 * whose first run renders the branch selected, or the template.
 *
 * @param parentNode - The parent HTML element the block renders into.
 * @param parentContext - The context of the scope holding the block.
 * @param referenceNode - The node to insert the block before, `null` to append it.
 * @param config - The block, a constant of the module of the template.
 * @param label - The text of the anchor created for the block.
 * @param kind - The marker the server writes around the block.
 * @param run - The callback of the binding, selecting what the block shows and rendering it.
 */
export function openBlock<Config extends BlockPosition & BindingSite>(parentNode: HTMLElement, parentContext: _Context, referenceNode: Comment | null, config: Config, label: string, kind: string, run: EffectCallback<_Context, unknown, Config>): void {
  const block = getNodeStrategy(parentContext).block(parentContext, parentNode, referenceNode, label, kind, config.last, config.slot);
  const container = containerSlot(parentContext, config.container);
  parentContext[container + BRANCH] = -1;
  parentContext[container + POSITION] = block.anchor ?? parentNode;
  openedBlock = block;
  try {
    _bindSite(parentContext, config, undefined, run);
  } finally {
    openedBlock = null;
  }
}

/**
 * Takes the block being opened (see {@link openBlock}): the first run of its binding reads it once, before rendering
 * what may open other blocks.
 *
 * @returns The block.
 */
export function takeOpenedBlock(): NodeBlock {
  const block = openedBlock!;
  openedBlock = null;
  return block;
}

/**
 * Renders the branch selected, when it is not the one rendered already. The first render, run synchronously by
 * {@link openBlock}, gets its nodes with the strategy of the context: in a hydration, it adopts the ones of the server.
 *
 * @param context - The context holding the block.
 * @param config - The block.
 * @param selected - The index of the branch to render, `null` to render none.
 * @param value - What the branch receives beside its position: the error, for the `@error` of an `@await`.
 * @param strategy - The strategy the branch gets its nodes with, the one of the context by default.
 * @returns `true` when a branch was rendered or destroyed, `false` also when what it rendered cleared the context.
 */
export function showBranch(context: _Context, config: Branches, selected: number | null, value?: unknown, strategy?: NodeStrategy): boolean {
  const container = containerSlot(context, config.container);
  const active = context[container + BRANCH] as number | null;
  if (active === -1) {
    const block = takeOpenedBlock();
    const nodeStrategy = getNodeStrategy(context);
    const parentNode = blockParent(context[container + POSITION] as Node);
    // The marker of the server holds the index of the branch it rendered, none when it rendered none
    renderBranch(context, config, container, selected, nodeStrategy.adopt(parentNode, block, selected === null ? '' : `${selected}`), value);
    nodeStrategy.close(parentNode, block);
    return true;
  }

  if (active === selected) {
    return false;
  }

  renderBranch(context, config, container, selected, strategy ?? getNodeStrategy(context), value);
  return !clearedMeanwhile(context, container);
}

/**
 * Destroys the active branch, if any, and renders the selected one, if any, getting its nodes with a strategy: its
 * context, or the branch itself when it renders inline, is held by the container of the block. A branch the block left
 * out (`null`) renders nothing, its index kept.
 *
 * A branch whose render throws halfway is cleared, its nodes removed (unless they are the ones of the server it adopts:
 * a hydration throwing leaves the DOM as it is; see `clearAbandoned`), and the block shows none: the next run selecting
 * it renders it again, instead of keeping what it rendered so far, alive and held by nothing, as the branch shown.
 *
 * @param context - The context holding the block.
 * @param config - The block.
 * @param container - The first slot of the container of the block.
 * @param selected - The index of the branch to render, `null` to render none.
 * @param nodeStrategy - The strategy the branch gets its nodes with.
 * @param value - What the branch receives beside its position.
 * @throws The error of the render of the branch.
 */
function renderBranch(context: _Context, config: Branches, container: number, selected: number | null, nodeStrategy: NodeStrategy, value: unknown): void {
  const position = context[container + POSITION] as Node;
  const parentNode = blockParent(position) as HTMLElement;
  const shown = context[container + CONTENT] as _Context | InlineBranch | null | undefined;
  // The nodes of the branch registered with `onLeave` leave while the selected one is inserted at the anchor
  if (Array.isArray(shown)) {
    clear(shown, true, context);
  } else if (shown) {
    clearInline(context, shown, true, parentNode, true);
  }

  context[container + BRANCH] = selected;
  context[container + CONTENT] = null;
  const branch = selected === null ? null : config.branches[selected];
  if (!branch) {
    return;
  }

  const anchor = blockAnchor(position);
  if (branch.base === undefined) {
    // The scope of the branch, held by the container only once rendered (see `startBlockRender`)
    const outer = startBlockRender();
    let scope: _Context | undefined;
    try {
      scope = branch.block(parentNode, context, anchor, nodeStrategy, value);
    } catch (error) {
      context[container + BRANCH] = null;
      endBlockRender(outer, true);
      throw error;
    }

    endBlockRender(outer, false);
    context[container + CONTENT] = scope;
  } else {
    // Held before it renders, so that clearing the context empties what a render failing halfway leaves
    context[container + CONTENT] = branch;
    try {
      renderInline(context, branch as Branch & InlineBranch, parentNode, anchor, nodeStrategy);
    } catch (error) {
      // In the first render of a @try, the branch is cleared with the scope holding it, its nodes removed by the @try
      if (!isInTryScope()) {
        context[container + BRANCH] = null;
        context[container + CONTENT] = null;
        clearInline(context, branch as Branch & InlineBranch, nodeStrategy === CREATE_NODES, parentNode);
      }

      throw error;
    }

    // Cleared meanwhile, the context no longer holds what the branch rendered since (see `clearedMeanwhile`)
    context[container + CONTENT] = branch;
  }
}
