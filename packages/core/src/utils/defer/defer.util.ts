import { membersOf } from '@xaendar/internals/dom';
import { untracked } from '@xaendar/reactivity';
import type { NoArgsVoidFunction } from '@xaendar/types';
import { _SSR_MARKERS, COMPONENT, CONTENT, LAYOUT, POSITION } from '../../costants';
import { ArmedTriggers } from '../../models/armed-triggers/armed-triggers';
import type { _Context } from '../../types/context.type';
import type { DeferBlock } from '../../types/defer-block.type';
import type { DeferRun } from '../../types/defer-run.type';
import type { DeferBlockFixture } from '../../types/defer-testing/defer-block-fixture.type';
import type { DeferBlockState } from '../../types/defer-testing/defer-block-state.type';
import type { InlineBranch } from '../../types/inline-branch.type';
import type { NodeStrategy } from '../../types/node-strategy.type';
import type { PlaceholderWatch } from '../../types/placeholder-watch.type';
import type { TriggerList } from '../../types/triggers/trigger-list.type';
import type { Trigger } from '../../types/triggers/trigger.type';
import { addCleanup, blockAnchor, blockParent, clear, clearedMeanwhile, containerSlot, endBlockRender, forEachChild, forEachInline, getNodeStrategy, nodesEnd, removeCleanup, startBlockRender, suspendScope } from '../context/context.util';
import { CREATE_NODES } from '../create-nodes/create-nodes.util';
import { registerDeferBlock, rendersDeferBlocksByHand, testsDeferBlocks } from '../defer-testing/defer-testing.util';
import { armTrigger, fireArmed, whenUsed } from '../hydration-triggers/hydration-triggers.util';
import { reportError } from '../report-error/report-error.util';
import { bindWhen, unbindWhen } from '../when-binding/when-binding.util';

/**
 * The elements watched by the triggers of a block none of which watches the elements of its `@placeholder`: none.
 */
const NO_ELEMENTS: readonly Element[] = /* @__PURE__ */ Object.freeze([]);
/**
 * The blocks whose modules loaded once, by their constant: a block rendered again finds them loaded, and shows no
 * `@loading` while its load settles.
 *
 * N.B. Deliberate, to save memory: one entry per block of a template, never per instance, in a weak set, since the
 * constant of the block is never written.
 */
const loadedBlocks = new WeakSet<DeferBlock>();

/**
 * Renders a `@defer` block: its `@placeholder`, if any, until the first of its triggers fires, then its content, once
 * the modules of the components only the content renders are loaded. Meanwhile the `@loading` is shown, if any; when the
 * modules fail to load, the `@error` is rendered with the error, or, without one, the error is reported as an uncaught
 * one (see `reportError`) and the `@placeholder` rendered again. The content is rendered once: the triggers are disarmed when the first one fires, and the
 * `when` expression, read by a binding (see `_bindEffect`), fires once it is truthy.
 *
 * The triggers following `prefetch`, and the expression of the `when` following it, load the modules without rendering
 * the content: the trigger rendering it waits for the same load, or starts another one when it failed. The
 * `@placeholder` is shown at least for its `minimum`, from when it is rendered. The `@loading` is shown once the modules
 * have loaded for its `after`, and the `@placeholder` has been shown for its `minimum`: it is never shown when they load
 * sooner. Once shown, it stays at least for its own `minimum`.
 *
 * The triggers are armed once the template holding the block is rendered, so that the element refs they name are
 * initialized, the ones of the elements following the block too. `visible`, `interaction` and `hover` watch the element
 * they name, or the elements the `@placeholder` renders where the block is: without any, the block waits for the
 * browser to be idle in their place. A block of the `@placeholder` replacing the elements, an `@if` once its data is
 * there, makes them watch the new ones (see {@link watchPlaceholder}). An `interaction` with the `@placeholder` is over
 * when the content replaces it: its listeners got the whole of it, and the focus alone, or the press of a button, is
 * none.
 *
 * In a page rendered on the server, the server rendered only the `@placeholder`, which the block adopts, its listeners
 * bound, while the component holding it hydrates: the other parts are created once a trigger fires, which is always
 * after the hydration. Nothing happens once the context is destroyed. In the tests, the block can be driven by hand
 * (see `registerDeferBlock`).
 *
 * N.B. Deliberate, to save memory: a block waiting is one object (see `DeferRun`), registered itself as what its scope
 * disposes, whose triggers are objects too (see `ArmedTriggers`), and it is released once it has nothing left to do: its
 * content, or its `@error`, is shown, so the scope keeps only the scope of that part in the container of the block, as
 * an `@if` does. Where the block renders is kept in its container (see `POSITION`), not in the object. Do not hold a
 * block shown for good with a closure, nor create for every block what only a test reads.
 *
 * @param parentNode - The parent HTML element the block is rendered into.
 * @param parentContext - The context owning the block.
 * @param referenceNode - The node to insert the block before, `null` to append it.
 * @param block - The triggers, the content and the blocks following it.
 */
export function _defer(parentNode: HTMLElement, parentContext: _Context, referenceNode: Comment | null, block: DeferBlock): void {
  const nodeStrategy = getNodeStrategy(parentContext);
  const nodeBlock = nodeStrategy.block(parentContext, parentNode, referenceNode, 'defer', _SSR_MARKERS.defer, block.last, block.slot);
  const slot = containerSlot(parentContext, block.container);
  parentContext[slot + POSITION] = nodeBlock.anchor ?? parentNode;
  const run: DeferRun = {
    parentContext,
    block,
    armed: null,
    prefetchArmed: null,
    when: null,
    prefetchWhen: null,
    placeholderEnd: 0,
    loadingEnd: 0,
    active: true,
    suspended: false,
    fired: false,
    settled: false,
    state: 'placeholder',
    loaded: undefined,
    dispose: disposeRun,
    suspend: suspendRun,
    resume: resumeRun
  };

  addCleanup(parentContext, run);

  // The placeholder the server rendered is adopted
  if (block.placeholder) {
    renderPart(parentContext, slot, block.placeholder, parentNode, nodeBlock.anchor, nodeStrategy.adopt(parentNode, nodeBlock, ''));
  }
  nodeStrategy.close(parentNode, nodeBlock);
  // Without a minimum the time stays 0, already passed: no number is allocated for the time it is rendered at
  if (block.placeholderMinimum) {
    run.placeholderEnd = performance.now() + block.placeholderMinimum;
  }

  // The tests drive the block by hand: only they get the object driving it
  if (testsDeferBlocks() && registerDeferBlock(parentNode, parentContext, createFixture(run))) {
    return;
  }

  if (block.triggers.length || block.prefetch?.length) {
    queueMicrotask(() => arm(run));
  }

  if (block.when) {
    run.when = bindWhen(parentContext, checkWhen, run, block.whenReads);
  }

  if (block.prefetchWhen) {
    run.prefetchWhen = bindWhen(parentContext, checkPrefetchWhen, run, block.prefetchWhenReads);
  }
}

/**
 * Creates the object a test drives a block with (see `DeferBlockFixture`).
 *
 * @param run - The block.
 * @returns The object.
 */
function createFixture(run: DeferRun): DeferBlockFixture {
  return {
    get state() {
      return run.state;
    },
    render: (next, failure) => renderByHand(run, next, failure)
  };
}

/**
 * Stops a block whose scope is cleared, disarming its triggers: the cleanup of the block (see `DeferRun.dispose`).
 *
 * N.B. Deliberate, to save memory: a function of the module, called with the block as `this`, instead of a closure
 * created for each block. Do not create the `dispose` in {@link _defer}.
 *
 * @param this - The block.
 */
function disposeRun(this: DeferRun): void {
  this.active = false;
  disarm(this);
}

/**
 * Disarms the triggers of a block, as the component holding it is suspended (see `suspendScope`): an observer of the
 * page watching its elements would hold the component for good.
 *
 * N.B. Deliberate, to save memory: a function of the module, as {@link disposeRun}.
 *
 * @param this - The block.
 */
function suspendRun(this: DeferRun): void {
  this.suspended = true;
  disarm(this);
}

/**
 * Arms again the triggers of a block still waiting for them, as the component holding it resumes: a timer starts over.
 *
 * @param this - The block.
 */
function resumeRun(this: DeferRun): void {
  this.suspended = false;
  // Rendered by hand by the tests, it never armed them
  if (!rendersDeferBlocksByHand()) {
    disarm(this);
    arm(this);
  }
}

/**
 * Disarms the triggers of a block, the ones loading its modules included.
 *
 * @param run - The block.
 */
function disarm(run: DeferRun): void {
  const { armed, prefetchArmed } = run;
  run.armed = null;
  run.prefetchArmed = null;
  armed?.disarm();
  prefetchArmed?.disarm();
}

/**
 * Arms the triggers of a block, once the template holding it is rendered, so that the element refs they name are
 * initialized, and again when the component holding it resumes (see `DeferRun.resume`).
 *
 * @param run - The block.
 */
function arm(run: DeferRun): void {
  // Before the microtask arming it ran, its component may have been suspended, or have armed it as it resumed
  if (!run.active || run.suspended || run.fired || run.armed || run.prefetchArmed) {
    return;
  }

  const { triggers, prefetch } = run.block;
  if (triggers.length) {
    run.armed = armList(run, triggers, fire);
  }

  if (prefetch?.length) {
    run.prefetchArmed = armList(run, prefetch, prefetchModules);
  }
}

/**
 * Arms a list of triggers of a block. The elements of the `@placeholder` are collected only for the triggers watching
 * them, and followed only when a block of the `@placeholder` may replace them (see {@link watchPlaceholder}).
 *
 * @param run - The block.
 * @param triggers - The triggers: the ones rendering its content, or the ones loading its modules.
 * @param fireList - What the list runs.
 * @returns The list.
 */
function armList(run: DeferRun, triggers: readonly Trigger[], fireList: (run: DeferRun) => void): ArmedTriggers<DeferRun> {
  const list = new ArmedTriggers(fireList, run);
  let watching = false;
  for (let i = 0; i < triggers.length; i++) {
    if (watchesElements(triggers[i])) {
      watching = true;
    } else {
      armTrigger(triggers[i], NO_ELEMENTS, list, run.parentContext);
    }
  }

  if (watching) {
    const { parentContext, block } = run;
    const placeholder = parentContext[containerSlot(parentContext, block.container) + CONTENT] as _Context | null;
    if (placeholder?.[LAYOUT].containers === undefined) {
      armWatching(run, triggers, elementsOf(run), list, list);
    } else {
      list.add(watchPlaceholder(run, triggers, list));
    }
  }

  return list;
}

/**
 * Arms the triggers of a block watching the elements of its `@placeholder` on them, or, without any, waits for the
 * browser to be idle in their place. The `interaction` rendering the content, which removes the elements, waits for the
 * user to be done with them (see `whenUsed`), the one loading the modules fires at the first event.
 *
 * @param run - The block.
 * @param triggers - The triggers, the ones watching no element passed over.
 * @param elements - The elements.
 * @param armed - The list disarming them.
 * @param list - The list of the block they belong to, which an interaction fires: `armed` itself, unless the elements
 *   may be replaced, which leaves an interaction already over to fire it.
 */
function armWatching(run: DeferRun, triggers: readonly Trigger[], elements: readonly Element[], armed: TriggerList, list: TriggerList): void {
  for (let i = 0; i < triggers.length; i++) {
    const trigger = triggers[i];
    if (!watchesElements(trigger)) {
      continue;
    }

    if (trigger === 'interaction' && elements.length && triggers === run.block.triggers) {
      armed.add(whenUsed(elements, list));
    } else {
      armTrigger(elements.length ? trigger : 'idle', elements, armed, run.parentContext);
    }
  }
}

/**
 * Arms the triggers of a block watching the elements of a `@placeholder` that holds blocks, an `@if` or a `@for` which
 * may replace them while the block waits: they are armed again on the new ones, and the other triggers of the block, a
 * timer, go on.
 *
 * N.B. An observer and a closure for each block, which the ones whose `@placeholder` holds no block never create.
 *
 * @param run - The block.
 * @param triggers - The triggers.
 * @param list - The list they belong to.
 * @returns What disarms them.
 */
function watchPlaceholder(run: DeferRun, triggers: readonly Trigger[], list: TriggerList): PlaceholderWatch {
  const { parentContext, block } = run;
  const watch: PlaceholderWatch = {
    run,
    triggers,
    list,
    observer: new MutationObserver(() => followPlaceholder(watch)),
    elements: elementsOf(run),
    armed: new ArmedTriggers(fireArmed, list),
    disarm: disarmPlaceholder
  };
  armWatching(run, triggers, watch.elements, watch.armed, list);
  watch.observer.observe(blockParent(parentContext[containerSlot(parentContext, block.container) + POSITION] as Node), { childList: true });
  return watch;
}

/**
 * Arms the triggers watching the elements of a `@placeholder` on the ones it renders now, when they are no longer the
 * same (see {@link watchPlaceholder}).
 *
 * @param watch - The triggers.
 */
function followPlaceholder(watch: PlaceholderWatch): void {
  const { run, triggers, list } = watch;
  const elements = elementsOf(run);
  if (elements.length === watch.elements.length && elements.every((element, index) => element === watch.elements[index])) {
    return;
  }

  watch.armed.disarm();
  watch.elements = elements;
  watch.armed = new ArmedTriggers(fireArmed, list);
  armWatching(run, triggers, elements, watch.armed, list);
}

/**
 * Disarms the triggers watching the elements of a `@placeholder` (see {@link watchPlaceholder}).
 *
 * @param this - The triggers.
 */
function disarmPlaceholder(this: PlaceholderWatch): void {
  this.observer.disconnect();
  this.armed.disarm();
}

/**
 * Tells whether a trigger watches the elements its block renders: `visible`, `interaction` or `hover` naming no element.
 *
 * @param trigger - The trigger.
 * @returns `true` when it watches them.
 */
function watchesElements(trigger: Trigger): boolean {
  if (typeof trigger !== 'string') {
    switch (trigger.kind) {
      case 'idle':
      case 'timer':
        return false;

      default:
        return !trigger.target;
    }
  }

  switch (trigger) {
    case 'visible':
    case 'interaction':
    case 'hover':
      return true;

    default:
      return false;
  }
}

/**
 * Releases a block that has nothing left to do: its content, or its `@error`, is shown, or its `@placeholder` again
 * for good, so its scope no longer holds it. A block a test may still drive stays.
 *
 * @param run - The block.
 */
function release(run: DeferRun): void {
  if (!testsDeferBlocks()) {
    removeCleanup(run.parentContext, run);
  }
}

/**
 * Reads the `when` expression of a block, firing the block once it is truthy, once the binding has run: the callback of
 * the binding of the expression (see `bindWhen`). Once the block has fired it reads nothing, so it never runs again.
 *
 * @param run - The block, whose `when` is defined.
 */
function checkWhen(run: DeferRun): void {
  if (!run.fired && run.block.when!.call(run.parentContext[COMPONENT], run.parentContext)) {
    queueMicrotask(() => run.active && fire(run));
  }
}

/**
 * Reads the `when` expression following the `prefetch` of a block, loading its modules once it is truthy: the callback
 * of the binding of the expression (see `bindWhen`). Once the block has fired it reads nothing, so it never runs
 * again.
 *
 * @param run - The block, whose `prefetchWhen` is defined.
 */
function checkPrefetchWhen(run: DeferRun): void {
  if (!run.fired && run.block.prefetchWhen!.call(run.parentContext[COMPONENT], run.parentContext)) {
    queueMicrotask(() => run.active && !run.fired && prefetchModules(run));
  }
}

/**
 * Replaces the part of a block shown with another one, created, or with nothing: a part created while the component
 * holding the block is suspended, its modules loaded meanwhile, is suspended too.
 *
 * @param run - The block.
 * @param next - The part to show.
 * @param part - Renders the part, `undefined` to show nothing.
 * @param failure - The error the modules failed to load with, for the `@error`.
 */
function show(run: DeferRun, next: DeferBlockState, part?: DeferBlock['error'], failure?: unknown): void {
  untracked(() => {
    run.state = next;
    const { parentContext } = run;
    const slot = containerSlot(parentContext, run.block.container);
    const shown = parentContext[slot + CONTENT] as _Context | null;
    if (shown) {
      clear(shown);
    }

    parentContext[slot + CONTENT] = null;
    if (part) {
      const position = parentContext[slot + POSITION] as Node;
      renderPart(parentContext, slot, part, blockParent(position) as HTMLElement, blockAnchor(position), CREATE_NODES, failure);
      // Resumed with the component, as what was rendered before its suspension
      if (!clearedMeanwhile(parentContext, slot) && run.suspended) {
        suspendScope(parentContext[slot + CONTENT] as _Context);
      }
    }
  });
}

/**
 * Renders a part of a block into its container. A part throwing halfway is cleared, its nodes removed (see
 * `startBlockRender`), and the container holds none: its nodes would stay when the block is removed.
 *
 * @param parentContext - The scope holding the block.
 * @param slot - The first slot of the container of the block.
 * @param part - Renders the part.
 * @param parentNode - The node the part is rendered into.
 * @param anchor - The node the nodes of the part are inserted before, `null` to append them.
 * @param nodeStrategy - How the nodes of the part are got.
 * @param failure - The error the modules failed to load with, for the `@error`.
 */
function renderPart(parentContext: _Context, slot: number, part: NonNullable<DeferBlock['error']>, parentNode: HTMLElement, anchor: Node | null, nodeStrategy: NodeStrategy, failure?: unknown): void {
  const outer = startBlockRender();
  try {
    parentContext[slot + CONTENT] = part(parentNode, parentContext, anchor, nodeStrategy, failure);
  } catch (error) {
    parentContext[slot + CONTENT] = null;
    endBlockRender(outer, true);
    throw error;
  }

  endBlockRender(outer, false);
}

/**
 * Loads the modules of the content of a block, once. A load failing before anything waits to render what it loads, a
 * prefetch, is forgotten: the trigger rendering the content starts another one.
 *
 * @param run - The block, whose `load` is defined.
 * @returns The load.
 */
function load(run: DeferRun): Promise<unknown> {
  if (!run.loaded) {
    run.loaded = run.block.load!();
    // Settled before a trigger renders the content (a prefetch), the load shows no @loading
    run.loaded.then(() => {
      run.settled = true;
      loadedBlocks.add(run.block);
    }, () => {
      run.fired ? run.settled = true : run.loaded = undefined;
    });
  }

  return run.loaded;
}

/**
 * Loads the modules of the content of a block without rendering it, silent when they fail to load: what the triggers
 * following `prefetch` run.
 *
 * @param run - The block, whose `load` is defined.
 */
function prefetchModules(run: DeferRun): void {
  load(run).catch(() => undefined);
}

/**
 * Runs a task once a time has come, while the block is rendered.
 *
 * @param run - The block.
 * @param time - The time, as `performance.now()` measures it.
 * @param task - The task.
 */
function at(run: DeferRun, time: number, task: NoArgsVoidFunction): void {
  const left = time - performance.now();
  left > 0 ? setTimeout(() => run.active && task(), left) : task();
}

/**
 * Renders the content of a block, once a trigger fires: the `@loading` while its modules load, then the content, or the
 * `@error`.
 *
 * @param run - The block.
 */
function fire(run: DeferRun): void {
  if (run.fired) {
    return;
  }

  run.fired = true;
  disarm(run);
  // Fired, the block reads its `when` expressions no more
  unbindWhen(run.parentContext, run.when);
  unbindWhen(run.parentContext, run.prefetchWhen);
  run.when = null;
  run.prefetchWhen = null;
  const { block } = run;
  if (!block.load) {
    at(run, run.placeholderEnd, () => complete(run));
    return;
  }

  // Started first: a @loading throwing as it is shown at once throws to the trigger, the content still coming
  load(run).then(() => settle(run, () => complete(run)), (failure: unknown) => settle(run, () => fail(run, failure)));
  if (block.loading) {
    at(run, Math.max(run.placeholderEnd, performance.now() + (block.loadingAfter ?? 0)), () => showLoading(run));
  }
}

/**
 * Shows the content of a block, the last part it shows: the block is released.
 *
 * @param run - The block.
 */
function complete(run: DeferRun): void {
  show(run, 'complete', run.block.content);
  release(run);
}

/**
 * Shows the `@loading` of a block, unless its modules have already loaded, by this block or by another one rendering
 * the same block before.
 *
 * @param run - The block, which declares a `@loading`.
 */
function showLoading(run: DeferRun): void {
  if (!run.settled && !loadedBlocks.has(run.block)) {
    show(run, 'loading', run.block.loading);
    run.loadingEnd = performance.now() + (run.block.loadingMinimum ?? 0);
  }
}

/**
 * Runs the task following the load of the modules of a block, once the `@placeholder` and the `@loading` have been
 * shown for their minimum.
 *
 * @param run - The block.
 * @param task - The task.
 */
function settle(run: DeferRun, task: NoArgsVoidFunction): void {
  run.settled = true;
  if (run.active) {
    at(run, Math.max(run.placeholderEnd, run.loadingEnd), task);
  }
}

/**
 * Shows the `@error` of a block whose modules failed to load, which handles the error as a `catch` does, or, without
 * one, reports the error as an uncaught one, nothing having handled it, and shows the `@placeholder` again: either way
 * the block is released, having nothing left to do.
 *
 * @param run - The block.
 * @param failure - The error the modules failed to load with.
 */
function fail(run: DeferRun, failure: unknown): void {
  const { error, placeholder } = run.block;
  if (error) {
    show(run, 'error', error, failure);
  } else {
    reportError(failure);
    show(run, 'placeholder', placeholder);
  }

  // The last part the block shows
  release(run);
}

/**
 * Shows a part of a block a test asks for, disarming its triggers: the content once its modules are loaded, unless the
 * block is destroyed meanwhile (the test over, its component removed), which then shows nothing.
 *
 * @param run - The block.
 * @param next - The part to show.
 * @param failure - The error the `@error` is rendered with.
 * @throws When the block does not declare the part, or is destroyed: its scope cleared, it has no place to show it.
 */
async function renderByHand(run: DeferRun, next: DeferBlockState, failure: unknown): Promise<void> {
  if (!run.active) {
    throw new Error(`The @defer is destroyed: it can no longer render its ${next === 'complete' ? 'content' : `@${next}`}`);
  }

  run.fired = true;
  disarm(run);
  const { block } = run;
  switch (next) {
    case 'placeholder':
      show(run, next, required(block.placeholder, '@placeholder'));
      break;

    case 'loading':
      show(run, next, required(block.loading, '@loading'));
      break;

    case 'error':
      show(run, next, required(block.error, '@error'), failure);
      break;

    default:
      if (block.load) {
        await load(run);
        if (!run.active) {
          return;
        }
      }

      show(run, next, block.content);
  }
}


/**
 * Returns a part of a block a test shows, throwing when the block does not declare it.
 *
 * @param part - The part, `undefined` when the block does not declare it.
 * @param keyword - The keyword of the part, named by the error.
 * @returns The part.
 * @throws When the block does not declare the part.
 */
function required<TPart>(part: TPart | undefined, keyword: string): TPart {
  if (!part) {
    throw new Error(`The @defer declares no ${keyword} to render`);
  }

  return part;
}

/**
 * The node of the block whose elements {@link elementsOf} collects, while it does.
 *
 * N.B. Deliberate, to save memory: collecting is synchronous, so the node travels through a variable of the module,
 * letting the visit of the contexts inside the part (see `forEachChild`) be a function of the module receiving only the
 * list, instead of an object holding both, created for every block. Do not pass an object.
 */
let watchedNode: Node | null = null;

/**
 * The elements {@link elementsOf} is collecting, emptied once it has copied them.
 *
 * N.B. Deliberate, to save memory: an array filled with `push` reserves room for many more elements than the one or two
 * a `@placeholder` renders, and the triggers keep the elements while the block waits. They are collected into this
 * array of the module, and the triggers get a copy of their exact number. Do not give them the array filled.
 */
const collected = /* @__PURE__ */ new Array<Element>();

/**
 * Returns the elements the part of a block shown renders where the block is: the ones its context, or a context it
 * holds, renders into the node of the block.
 *
 * @param run - The block.
 * @returns The elements, an array of their exact number.
 */
function elementsOf(run: DeferRun): Element[] {
  const { parentContext } = run;
  const slot = containerSlot(parentContext, run.block.container);
  const context = parentContext[slot + CONTENT] as _Context | null;
  if (context) {
    watchedNode = blockParent(parentContext[slot + POSITION] as Node);
    collectElements(context, collected);
    watchedNode = null;
  }

  const elements = collected.slice();
  collected.length = 0;
  return elements;
}

/**
 * Collects the elements a context, or a context it holds, renders into the node of the block (see {@link elementsOf}).
 *
 * @param context - The context.
 * @param elements - The elements, filled as they are found.
 */
function collectElements(context: _Context, elements: Element[]): void {
  for (let i = context[LAYOUT].nodes; i < nodesEnd(context); i++) {
    collectElement(context[i] as Node | null | undefined, elements);
  }

  forEachInline(context, collectInlineElements, elements);
  forEachChild(context, collectElements, elements);
}

/**
 * Collects the elements a branch rendered inline into a context renders into the node of the block (see
 * {@link elementsOf}).
 *
 * @param context - The context the branch is rendered into.
 * @param branch - The branch.
 * @param elements - The elements, filled as they are found.
 */
function collectInlineElements(context: _Context, branch: InlineBranch, elements: Element[]): void {
  const { base, nodes } = branch;
  for (let i = 0; i < nodes.length; i++) {
    collectElement(context[base + nodes[i]] as Node | null | undefined, elements);
  }
}

/**
 * Collects a node when it is an element rendered into the node of the block (see {@link elementsOf}).
 *
 * @param node - The node, nothing for an empty slot.
 * @param elements - The elements, filled as they are found.
 */
function collectElement(node: Node | null | undefined, elements: Element[]): void {
  const members = membersOf(node);
  if (members?.nodeType === Node.ELEMENT_NODE && members.parentNode === watchedNode) {
    elements.push(node as Element);
  }
}
