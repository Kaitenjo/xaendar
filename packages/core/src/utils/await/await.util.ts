import { membersOf } from '@xaendar/internals/dom';
import type { ReadonlyResource } from '@xaendar/reactivity';
import { untracked } from '@xaendar/reactivity';
import { _SSR_MARKERS, COMPONENT, CONTENT, MAX_BLOCK_RENDERS, POSITION } from '../../costants';
import type { AwaitBlock } from '../../types/await/await-block.type';
import type { _Context } from '../../types/context.type';
import { openBlock, showBranch } from '../branch/branch.util';
import { ClaimNodes, hostOf } from '../claim-nodes/claim-nodes.util';
import { containerSlot, refresh, setNodeStrategy, update } from '../context/context.util';
import { CREATE_NODES } from '../create-nodes/create-nodes.util';
import { DEV_MODE } from '../dev-mode/dev-mode.util';
import { HYDRATION } from '../hydration-flag/hydration-flag.util';
import { _removeNode } from '../node-removal/node-removal.util';
import { reportError } from '../report-error/report-error.util';
import { enableStaleRemoval } from '../stale-attributes/stale-attributes.util';
import { insertPart } from '../stream-parts/stream-parts.util';

/**
 * The index of the `@loading` among the branches of an `@await` (see `AwaitBlock`), the content being the first one.
 */
const LOADING = 1;
/**
 * The index of the `@error` among the branches of an `@await`.
 */
const ERROR = 2;
/**
 * The branch of an `@await` each rank of {@link rankOf} selects: the content, none, the `@loading`, the `@error`.
 */
const RANK_BRANCHES: readonly (number | null)[] = [0, null, LOADING, ERROR];
/**
 * The error of the first resource in error the last selection of an `@await` met (see {@link selectAwaited}), taken at
 * once by the run that selected it (see {@link takeFailure}).
 *
 * N.B. Deliberate: the selection runs synchronously and its run reads the error right after it, so the error travels
 * through a variable of the module instead of an object per selection.
 */
let failure: unknown;

/**
 * Renders an `@await` block: the `@error` when one of the resources it lists is in error (the error of the first one,
 * in order, its variable), else the `@loading` when one loads (`loading`, or `reloading` with no value to show), else the
 * content when every resource holds a value (`hasValue()`, whatever its status: an `idle` one holding its
 * `defaultValue` too), the type-check narrowing each one in it, else nothing: a resource holding `undefined` (`idle`
 * without a `defaultValue`) keeps the content from rendering. A `reload()` keeps the content shown, with the value it
 * had; new params load from the `defaultValue`, the `@loading` shown, or keep the content too with `keepValue`.
 *
 * The block is a constant of the module of the template (see `AwaitBlock`), rendered as an `@if`: its binding selects
 * the branch from the statuses of the resources, every one read, so that it follows each of them, and renders it,
 * inline into the context holding the block when it declares nothing and renders no block. A block declaring no
 * `@loading` renders nothing while a resource loads; one declaring no `@error` renders nothing for an error, which it
 * reports (`reportError`) each time it starts showing one, as an error no listener handles: the error is never thrown,
 * so an enclosing `@try` does not catch it. An `@error` reading its error shown while another error is selected (another
 * resource fails first, a reload fails again) keeps its nodes: the variable is set again and what reads it updated.
 *
 * In a hydration the first render adopts the branch of the server when the browser selects the same one: a resource
 * whose value the page transfers (a `key`) holds it at once, while one loading again in the browser selects its
 * `@loading`, and the block is rendered again, with a warning. A block whose resources the server still loads, in a
 * streamed page, adopts its `@loading`, then the part holding its content once it arrives (see {@link showPart}).
 *
 * @param parentNode - The parent HTML element the block renders into.
 * @param parentContext - The context of the scope holding the block, which its resources read.
 * @param referenceNode - The node to insert the block before, `null` to append it.
 * @param config - The resources and the branches of the block, a constant of the module of the template.
 */
export function _await(parentNode: HTMLElement, parentContext: _Context, referenceNode: Comment | null, config: AwaitBlock): void {
  openBlock(parentNode, parentContext, referenceNode, config, 'await', _SSR_MARKERS.await, _runAwait);
}

/**
 * Selects the branch of an `@await` and renders it: the callback of the binding of {@link _await}, shared by every
 * `@await`. Only the selection is tracked. The compiler names it in the binding.
 *
 * @param context - The context holding the block.
 * @param _target - Unused: the block keeps its state in its container.
 * @param config - The block.
 * @throws When the branches rendered keep changing the resources (see `MAX_BLOCK_RENDERS`), or the error of a render.
 */
export function _runAwait(context: _Context, _target: unknown, config: AwaitBlock): void {
  let selected = selectAwaited(context, config);
  let error = takeFailure();
  // As for an @if, the branch rendered may change the resources (a component of the content reloading one)
  for (let renders = 1; untracked(() => showAwaited(context, config, selected, error)); renders++) {
    const again = selectAwaited(context, config);
    const latest = takeFailure();
    if (again === selected) {
      if (again === ERROR) {
        untracked(() => setError(context, config, latest));
      }

      return;
    }

    if (renders === MAX_BLOCK_RENDERS) {
      throw new Error(DEV_MODE ? `An @await rendered ${MAX_BLOCK_RENDERS} times in a row: the content of each branch changes the resources selecting another one` : '@await: endless renders');
    }

    selected = again;
    error = latest;
  }
}

/**
 * Selects the branch of an `@await` from a list of resources (see {@link _await}): the server renders the block with it.
 *
 * @param resources - The resources the block lists, in order.
 * @returns The index of the branch, `0` the content, `1` the `@loading`, `2` the `@error`, `null` for none, whether the
 *   block declares it or not.
 */
export function _selectAwaited(resources: readonly ReadonlyResource<unknown>[]): number | null {
  let rank = 0;
  for (let i = 0; i < resources.length; i++) {
    rank = Math.max(rank, rankOf(resources[i]));
  }

  return RANK_BRANCHES[rank];
}

/**
 * Selects the branch of an `@await` from the resources its expressions give, every one read, keeping the error of the
 * first one in error in {@link failure}.
 *
 * @param context - The context holding the block, which the expressions read.
 * @param config - The block.
 * @returns The index of the branch selected, `null` when none is.
 */
function selectAwaited(context: _Context, config: AwaitBlock): number | null {
  const component = context[COMPONENT];
  const { resources } = config;
  let rank = 0;
  for (let i = 0; i < resources.length; i++) {
    const resource = resources[i].call(component, context);
    const own = rankOf(resource);
    if (own === 3 && rank !== 3) {
      failure = resource.error();
    }

    rank = Math.max(rank, own);
  }

  return RANK_BRANCHES[rank];
}

/**
 * Takes the error the last selection of an `@await` kept, leaving none, so that the module holds no error once the run
 * read it.
 *
 * @returns The error, `undefined` when no resource is in error.
 */
function takeFailure(): unknown {
  const error = failure;
  failure = undefined;
  return error;
}

/**
 * Tells what a resource asks an `@await` to show, from the least to the most pressing: `0` its value (the content), `1`
 * nothing, with no value to show (a value `undefined`, as `idle` without a `defaultValue`), `2` the `@loading`
 * (`loading`, or `reloading` with no
 * value), `3` the `@error`.
 *
 * @param resource - The resource.
 * @returns The rank.
 */
function rankOf(resource: ReadonlyResource<unknown>): number {
  const status = resource.status();
  if (status === 'error') {
    return 3;
  }

  if (status === 'loading') {
    return 2;
  }

  if (resource.hasValue()) {
    return 0;
  }

  return status === 'reloading' ? 2 : 1;
}

/**
 * Renders the branch of an `@await` selected, when it is not the one shown: an error with no `@error` to show it is
 * reported. When the `@error` stays shown, its variable takes the error selected.
 *
 * @param context - The context holding the block.
 * @param config - The block.
 * @param selected - The index of the branch selected, `null` for none.
 * @param error - The error of the first resource in error, for the `@error`.
 * @returns `true` when a branch was rendered or destroyed, `false` also when what it rendered cleared the context.
 */
function showAwaited(context: _Context, config: AwaitBlock, selected: number | null, error: unknown): boolean {
  if (HYDRATION && selected !== LOADING && showPart(context, config, selected, error)) {
    // Cleared by what the part rendered, the context has nothing more to render (see `clearedMeanwhile`)
    return context[containerSlot(context, config.container) + POSITION] !== undefined;
  }

  if (showBranch(context, config, selected, error)) {
    if (selected === ERROR && !config.branches[ERROR]) {
      reportError(error);
    }

    return true;
  }

  if (selected === ERROR) {
    setError(context, config, error);
  }

  return false;
}

/**
 * Renders the branch of an `@await` hydrated with its `@loading` while the server still loaded its resources, adopting
 * the part of the streamed page holding what the server rendered for it, as a hydration does (see `ClaimNodes`): its
 * components hydrate with the values the part transferred, and load nothing again.
 *
 * @param context - The context holding the block.
 * @param config - The block.
 * @param selected - The index of the branch selected, `null` for none.
 * @param error - The error of the first resource in error, for the `@error`.
 * @returns `true` when a part was adopted, `false` when there is none: the block renders the branch by itself.
 * @throws The error of the render of the branch, the nodes of the part removed.
 */
function showPart(context: _Context, config: AwaitBlock, selected: number | null, error: unknown): boolean {
  const container = containerSlot(context, config.container);
  const part = insertPart(context[container + POSITION] as Node, selected);
  if (!part) {
    return false;
  }

  const { parent, anchor, nodes } = part;
  enableStaleRemoval();
  const claim = new ClaimNodes(hostOf(parent), false, true);
  claim.startAt(parent, nodes[0] ?? anchor);
  try {
    showBranch(context, config, selected, error, claim);
  } catch (thrown) {
    for (let i = 0; i < nodes.length; i++) {
      membersOf(nodes[i]).parentNode === parent && _removeNode(parent, nodes[i]);
    }

    throw thrown;
  }

  claim.close(parent, { anchor, marker: '' });
  // Its hydration is over: the scopes of the branch create what they render from now on, as the ones around already do
  setNodeStrategy(context, CREATE_NODES);
  return true;
}

/**
 * Sets the variable of the `@error` of an `@await` shown, when its content reads it, to the error selected, refreshing
 * what reads it when it changed.
 *
 * @param context - The context holding the block.
 * @param config - The block.
 * @param error - The error selected.
 */
function setError(context: _Context, config: AwaitBlock, error: unknown): void {
  const branch = config.branches[ERROR];
  // A branch reading its error renders in a scope of its own, held by the container
  if (branch?.variable !== undefined) {
    const scope = context[containerSlot(context, config.container) + CONTENT] as _Context | undefined;
    // None once the branch it rendered cleared the context
    if (scope && update(scope, branch.variable, error)) {
      refresh(scope, [branch.id!]);
    }
  }
}
