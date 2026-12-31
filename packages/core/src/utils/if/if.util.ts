import { untracked } from '@xaendar/reactivity';
import { _SSR_MARKERS, BRANCH, MAX_BLOCK_RENDERS } from '../../costants';
import type { _Context } from '../../types/context.type';
import type { BlockConfig } from '../../types/if/block-config.type';
import { openBlock, showBranch } from '../branch/branch.util';
import { clearedMeanwhile, containerSlot } from '../context/context.util';
import { DEV_MODE } from '../dev-mode/dev-mode.util';
import { reportError } from '../report-error/report-error.util';
import { _selectBranchIndex } from '../select-branch/select-branch.util';

/**
 * Renders an `@if` / `@else if` / `@else` chain: the first branch, in order, whose condition holds, none when no
 * condition holds and there is no `@else`.
 *
 * The chain is a constant of the module of the template (see `BlockConfig`), whose conditions are functions of the
 * module called with the component and the context. The evaluation is a binding (see `_bindSite`), so it is
 * automatically re-executed whenever any signal or variable of the template read by the conditions changes. On each
 * re-execution, the current state (which branch is active) and the related cleanup functions are only updated if the
 * active branch has actually changed.
 *
 * The state of the block lives in its container (see `CONTAINER_SLOTS`): the branch rendered, the index of that branch,
 * `-1` until the first run, and its anchor, or the node it renders into when it is the last node of its parent. A branch
 * declaring no variable and rendering no block is rendered inline into the context holding the block (see
 * `InlineBranch`), any other one in a context of its own.
 *
 * The first render gets its nodes with the strategy of the context: in the hydration of a component, the branch the
 * server rendered is adopted when the browser selects the same one, while a block the server rendered with another
 * branch is emptied, with a warning, and the branch created. Every later render reads the strategy of the context
 * again: once the hydration ends, the one creating the nodes.
 *
 * @param parentNode - The parent HTML element where the conditional structure is applied.
 * @param parentContext - The context of the scope holding the chain, which its conditions read.
 * @param referenceNode - The node to insert the structure before, `null` to append it.
 * @param config - The branches of the chain, a constant of the module of the template.
 * @param kind - The marker the server writes around the structure: the one of `@if`, or of `@switch`, which renders
 *   through it.
 */
export function _if(parentNode: HTMLElement, parentContext: _Context, referenceNode: Comment | null, config: BlockConfig, kind: string = _SSR_MARKERS.if): void {
  openBlock(parentNode, parentContext, referenceNode, config, 'if', kind, _runIf);
}

/**
 * Selects the branch of an `@if` and renders it: the callback of the binding of {@link _if}, shared by every `@if`. Only
 * the conditions are tracked. The compiler names it in the binding.
 *
 * A branch throwing as it renders in a later run leaves the block empty (see `showBranch`), its error the one of the
 * effect; when what it did before throwing (the `onInit` of a component of it) made the conditions select another
 * branch, the error is reported and that branch rendered, since no change to come would select it.
 *
 * @param context - The context holding the block.
 * @param _target - Unused: the block keeps its state in its container.
 * @param config - The block.
 * @throws The error of the branch, unless another one takes its place.
 */
export function _runIf(context: _Context, _target: unknown, config: BlockConfig): void {
  const container = containerSlot(context, config.container);
  const first = context[container + BRANCH] === -1;
  let selected = selectBranch(context, config);
  /*
    The branch rendered may write what the conditions read (an input of its component, an `onInit`): the effect running
    is not notified of a write made during its own run, so they are read again, tracked, after each render, the first
    one included (reading the effect again once watched, `_runBinding` does not run it again for a write of its own
    run): only after a render, so that a run keeping its branch evaluates them once
  */
  for (let renders = 1; ; renders++) {
    try {
      if (!untracked(() => showBranch(context, config, selected))) {
        return;
      }
    } catch (error) {
      // The error of a first render is the one of what renders the block
      if (first || clearedMeanwhile(context, container) || selectBranch(context, config) === selected) {
        throw error;
      }

      reportError(error);
    }

    const again = selectBranch(context, config);
    if (again === selected) {
      return;
    }

    if (renders === MAX_BLOCK_RENDERS) {
      throw new Error(DEV_MODE ? `An @if or a @switch rendered ${MAX_BLOCK_RENDERS} times in a row: the content of each branch changes the conditions selecting another one` : '@if: endless renders');
    }

    selected = again;
  }
}

/**
 * Selects the branch of an `@if` or a `@switch`.
 *
 * @param context - The context holding the block.
 * @param config - The block.
 * @returns The index of the branch selected, `null` when none is.
 */
function selectBranch(context: _Context, config: BlockConfig): number | null {
  // The @default of a @switch holds only when no @case does, wherever it is written
  const index = _selectBranchIndex(config, context, true);
  return index === -1 ? null : index;
}
