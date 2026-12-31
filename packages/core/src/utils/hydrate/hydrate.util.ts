import { membersOf } from '@xaendar/internals/dom';
import { untracked } from '@xaendar/reactivity';
import type { NoArgsVoidFunction } from '@xaendar/types';
import { _SSR_MARKERS, COMPONENT, HEADER, POSITION } from '../../costants';
import type { _Context } from '../../types/context.type';
import type { HydrateBlock } from '../../types/hydrate-block.type';
import type { HydrateRun } from '../../types/hydrate-run.type';
import type { NodeBlock } from '../../types/node-block.type';
import type { NodeStrategy } from '../../types/node-strategy.type';
import type { RecordedEvents } from '../../types/recorded-events.type';
import type { _StreamSwap } from '../../types/stream-swap.type';
import { ClaimNodes, hostOf } from '../claim-nodes/claim-nodes.util';
import { _scope, addCleanup, clear, containerSlot, getNodeStrategy, removeCleanup, renderBlock, setNodeStrategy, suspendScope, trackNode } from '../context/context.util';
import { setAdopted } from '../hydrating-components/hydrating-components.util';
import { armTriggers, isInteraction, keepInert, recordEvents, replayEvents, watchedTriggers } from '../hydration-triggers/hydration-triggers.util';
import { reportError } from '../report-error/report-error.util';
import { enableStaleRemoval } from '../stale-attributes/stale-attributes.util';
import { onStreamSwap } from '../stream-parts/stream-parts.util';
import { bindWhen, unbindWhen } from '../when-binding/when-binding.util';

/**
 * The nodes of the server of a run holding none: before they are skipped, and once its content adopted them.
 */
const NO_NODES: readonly Node[] = /* @__PURE__ */ Object.freeze([]);

/**
 * The events telling the state their target is left in, kept when the modules of a block fail to load (see
 * {@link isStateEvent}).
 */
const STATE_EVENTS: readonly string[] = ['input', 'change', 'toggle', 'close'];

/**
 * Renders a `@hydrate` block, whose content the server rendered waits for the first of its triggers to hydrate.
 *
 * In a page rendered on the server, the content stays as the server rendered it, inert, while the component holding it
 * hydrates: its nodes are owned by the context, which removes them, and moves them with the row of a `@for`. The events
 * on it are recorded, unless only `when` triggers it. Once a trigger fires and the modules of the components only the
 * content renders are loaded, the content adopts its nodes, the components it holds hydrate whatever their
 * `@WebComponent` declares, and the events are replayed. What the state changed meanwhile is rendered again, without
 * warnings. When the modules fail to load, the error is reported as an uncaught one (see `reportError`), nothing handling
 * it, and the content stays inert until the next interaction of the user with it, whatever its triggers, which loads
 * them again (see {@link waitForRetry}).
 *
 * `visible`, `interaction` and `hover` watch the elements of the content: content the server rendered without elements
 * waits for the browser to be idle in their place. The `when` expression is read by a binding (see `bindWhen`), and
 * fires once it is truthy. The triggers following `prefetch`, and the expression of the `when` following it, load the modules of the
 * content without hydrating it: the trigger hydrating it waits for the same load. With `never`, the content stays the
 * HTML of the server for good: no event is recorded and no module is loaded.
 *
 * In a page rendered in the browser, the block is as if it were not there: the content is rendered as soon as its
 * modules are loaded, whatever its triggers. Nothing happens once the context is destroyed.
 *
 * N.B. Deliberate, to save memory: a block waiting is one object (see `HydrateRun`), registered itself as what its
 * context disposes, whose triggers are objects too (see `armTriggers`), and it is released once its content is rendered
 * or hydrated. A block with nothing to wait for, in a page rendered in the browser without modules to load, or declaring
 * `never`, creates none. Do not hold a block with a closure, nor create one for a block that waits for nothing.
 *
 * @param parentNode - The parent HTML element the block is rendered into.
 * @param parentContext - The context owning the block.
 * @param referenceNode - The node to insert the block before, `null` to append it.
 * @param block - The triggers and the content.
 */
export function _hydrate(parentNode: HTMLElement, parentContext: _Context, referenceNode: Comment | null, block: HydrateBlock): void {
  const nodeStrategy = getNodeStrategy(parentContext);
  const nodeBlock = nodeStrategy.block(parentContext, parentNode, referenceNode, 'hydrate', _SSR_MARKERS.hydrate, block.last, block.slot);
  const slot = containerSlot(parentContext, block.container);
  parentContext[slot + POSITION] = nodeBlock.anchor;
  if (nodeBlock.marker === undefined) {
    // Rendered in the browser with nothing to load: as if the block were not there
    if (!block.load) {
      parentContext[slot] = untracked(() => renderBlock(block.content, parentNode, parentContext, nodeBlock.anchor, nodeStrategy.adopt(parentNode, nodeBlock, ''), undefined));
      return;
    }

    const loading = createRun(parentNode, parentContext, slot, nodeBlock, block, NO_NODES);
    load(loading, () => {
      show(loading, nodeStrategy.adopt(parentNode, nodeBlock, ''));
      removeCleanup(parentContext, loading);
    });
    return;
  }

  /*
    The nodes the server rendered stay, owned by a scope of their own until the content adopts them, which removes them
    as its own: in an element, by the element
  */
  const serverNodes = nodeStrategy.skip(parentNode, nodeBlock);
  if (block.track && serverNodes.length) {
    parentContext[slot] = holdServerNodes(parentNode, parentContext, serverNodes);
  }

  const elements = elementsOf(serverNodes);
  // Recording its events would stop them for good: the content stays plain HTML, and its modules are never loaded
  if (block.triggers.includes('never')) {
    keepInert(elements);
    return;
  }

  const run = createRun(parentNode, parentContext, slot, nodeBlock, block, serverNodes);
  // While a streamed page is read, its parts replace nodes of the content
  run.unlisten = onStreamSwap(swap => swapServerNodes(run, swap));
  const triggers = arm(run, elements);

  if (block.prefetchWhen) {
    run.prefetchWhen = bindWhen(parentContext, checkPrefetchWhen, run, block.prefetchWhenReads);
  }

  if (block.when) {
    run.when = bindWhen(parentContext, checkWhen, run, block.whenReads);
  }

  // Recorded until the content is hydrated, after its trigger fires too, while its modules load
  if (triggers.length && elements.length) {
    const recorded = record(run, elements);
    // Fired once the block has been rendered: what the contract recorded was an interaction too
    if (recorded.events.some(isInteraction)) {
      queueMicrotask(() => run.active && interact(run));
    }
  }
}

/**
 * Records the events on the content of a block until it is hydrated (see `recordEvents`).
 *
 * @param run - The block.
 * @param elements - The elements the server rendered for the block.
 * @returns The events recorded.
 */
function record(run: HydrateRun, elements: Element[]): RecordedEvents {
  const recorded = recordEvents(elements, () => interact(run));
  run.recorded = recorded;
  addCleanup(run.parentContext, recorded.stop);
  return recorded;
}

/**
 * Arms the triggers of a block waiting for them, the ones loading its modules included, on the elements the server
 * rendered: an interaction fires through the events recorded instead.
 *
 * @param run - The block.
 * @param elements - The elements the server rendered for the block.
 * @returns The triggers firing the block, the elements they watch resolved.
 */
function arm(run: HydrateRun, elements: Element[]): readonly HydrateBlock['triggers'][number][] {
  const { block, parentContext } = run;
  const triggers = watchedTriggers(block.triggers, elements);
  const prefetch = block.prefetch && watchedTriggers(block.prefetch, elements);
  run.interaction = triggers.includes('interaction');
  run.prefetchInteraction = !!prefetch?.includes('interaction');
  run.armed = armTriggers(run.interaction ? triggers.filter(trigger => trigger !== 'interaction') : triggers, elements, fire, run, parentContext);
  if (prefetch) {
    run.prefetchArmed = armTriggers(run.prefetchInteraction ? prefetch.filter(trigger => trigger !== 'interaction') : prefetch, elements, prefetchModules, run, parentContext);
  }

  return triggers;
}

/**
 * Creates a block waiting, which its context disposes (see `HydrateRun`).
 *
 * @param parentNode - The parent HTML element the block is rendered into.
 * @param parentContext - The context owning the block.
 * @param slot - The slot of the container of the block in the context.
 * @param nodeBlock - The block, as the node strategy opened it.
 * @param block - The triggers and the content.
 * @param serverNodes - The nodes the server rendered, none in a page rendered in the browser.
 * @returns The block.
 */
function createRun(parentNode: HTMLElement, parentContext: _Context, slot: number, nodeBlock: NodeBlock, block: HydrateBlock, serverNodes: readonly Node[]): HydrateRun {
  const run: HydrateRun = {
    parentNode,
    parentContext,
    slot,
    nodeBlock,
    block,
    armed: null,
    prefetchArmed: null,
    when: null,
    prefetchWhen: null,
    serverNodes,
    active: true,
    suspended: false,
    fired: false,
    failed: false,
    hydrated: false,
    interaction: false,
    prefetchInteraction: false,
    recorded: undefined,
    loaded: undefined,
    unlisten: undefined,
    dispose: disposeRun,
    suspend: suspendRun,
    resume: resumeRun
  };
  addCleanup(parentContext, run);
  return run;
}

/**
 * Stops a block whose context is cleared, disarming its triggers: the cleanup of the block (see `HydrateRun.dispose`).
 *
 * N.B. Deliberate, to save memory: a function of the module, called with the block as `this`, instead of a closure
 * created for each block. Do not create the `dispose` in {@link createRun}.
 *
 * @param this - The block.
 */
function disposeRun(this: HydrateRun): void {
  this.active = false;
  this.unlisten?.();
  disarm(this);
}

/**
 * Disarms the triggers of a block waiting for them, as the component holding it is suspended (see `suspendScope`): an
 * observer of the page watching its elements would hold the component for good.
 *
 * N.B. Deliberate, to save memory: a function of the module, as {@link disposeRun}.
 *
 * @param this - The block.
 */
function suspendRun(this: HydrateRun): void {
  this.suspended = true;
  disarm(this);
}

/**
 * Arms again the triggers of a block still waiting for them, as the component holding it resumes: a timer starts over.
 * A block rendered in the browser, waiting only for its modules, has none.
 *
 * @param this - The block.
 */
function resumeRun(this: HydrateRun): void {
  this.suspended = false;
  if (!this.fired && this.nodeBlock.marker !== undefined) {
    disarm(this);
    arm(this, elementsOf(this.serverNodes));
  }
}

/**
 * Disarms the triggers of a block, the ones loading its modules included.
 *
 * @param run - The block.
 */
function disarm(run: HydrateRun): void {
  const { armed, prefetchArmed } = run;
  run.armed = null;
  run.prefetchArmed = null;
  armed?.disarm();
  prefetchArmed?.disarm();
}

/**
 * Reads the `when` expression of a block, firing the block once it is truthy, once the binding has run: the callback of
 * the binding of the expression (see `bindWhen`). Once the block has fired it reads nothing, so it never runs again.
 *
 * @param run - The block, whose `when` is defined.
 */
function checkWhen(run: HydrateRun): void {
  if (!run.fired && run.block.when!.call(run.parentContext[COMPONENT], run.parentContext)) {
    queueMicrotask(() => run.active && fire(run));
  }
}

/**
 * Reads the `when` expression following the `prefetch` of a block, loading the modules of its content once it is
 * truthy: the callback of the binding of the expression (see `bindWhen`). Once the block has fired it reads nothing,
 * so it never runs again.
 *
 * @param run - The block, whose `prefetchWhen` is defined.
 */
function checkPrefetchWhen(run: HydrateRun): void {
  if (!run.fired && run.block.prefetchWhen!.call(run.parentContext[COMPONENT], run.parentContext)) {
    queueMicrotask(() => run.active && !run.fired && prefetchModules(run));
  }
}

/**
 * Loads the modules of the content of a block, once, for the trigger hydrating it and the ones prefetching them. A load
 * that fails is forgotten: what needs the modules next loads them again.
 *
 * @param run - The block, whose `load` is defined.
 * @returns The load.
 */
function loadModules(run: HydrateRun): Promise<unknown> {
  return run.loaded ??= run.block.load!().catch((error: unknown) => {
    run.loaded = undefined;
    throw error;
  });
}

/**
 * Loads the modules of the content of a block without hydrating it: a failed prefetch is not reported, the trigger
 * hydrating the content loads them again.
 *
 * @param run - The block, whose `load` is defined.
 */
function prefetchModules(run: HydrateRun): void {
  loadModules(run).catch(() => undefined);
}

/**
 * Runs a task once the modules of the content of a block are loaded, while the block is rendered: when they fail to load,
 * the error is reported as an uncaught one and `onError` runs.
 *
 * @param run - The block.
 * @param onLoad - The task.
 * @param onError - Runs when the modules fail to load.
 */
function load(run: HydrateRun, onLoad: NoArgsVoidFunction, onError?: NoArgsVoidFunction): void {
  if (!run.block.load) {
    onLoad();
    return;
  }

  loadModules(run).then(() => run.active && onLoad(), (error: unknown) => {
    if (run.active) {
      reportError(error);
      onError?.();
    }
  });
}

/**
 * Renders the content of a block, getting its nodes with a strategy: its context takes the container of the block, in
 * place of the scope holding the nodes of the server, if any, whose nodes the content adopted. Rendered while the
 * component holding the block is suspended, its modules loaded meanwhile, it is suspended too.
 *
 * @param run - The block.
 * @param strategy - The node strategy.
 * @returns The context of the content.
 */
function show(run: HydrateRun, strategy: NodeStrategy): _Context {
  const { parentContext } = run;
  const content = untracked(() => renderBlock(run.block.content, run.parentNode, parentContext, run.nodeBlock.anchor, strategy, undefined));
  parentContext[run.slot] = content;
  if (!run.active) {
    // The component was destroyed by what the content rendered: the bindings after it stop too (see `clearedMeanwhile`)
    clear(content, false);
  } else if (run.suspended) {
    // Resumed with the component, as what was rendered before its suspension
    suspendScope(content);
  }

  return content;
}

/**
 * Hydrates the content of a block, once its modules are loaded: it adopts the nodes of the server, rendering again
 * without warnings what the state changed meanwhile, then the events recorded are replayed.
 *
 * @param run - The block.
 */
function fire(run: HydrateRun): void {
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
  hydrate(run);
}

/**
 * Hydrates the content of a block whose trigger fired once its modules are loaded, or makes it wait for the next
 * interaction of the user when they fail to load.
 *
 * @param run - The block.
 */
function hydrate(run: HydrateRun): void {
  load(run, () => adopt(run), () => waitForRetry(run));
}

/**
 * Makes a block whose modules failed to load wait for the next interaction of the user with its content, which loads them
 * again (see {@link interact}): the network may be back by then. What the user did is forgotten, since the user does it
 * again on content that did not answer, but for the events telling the state of a field or of what is open, which
 * stay: a form sent then has the values typed before.
 *
 * @param run - The block.
 */
function waitForRetry(run: HydrateRun): void {
  run.failed = true;
  const { recorded } = run;
  if (recorded) {
    // The same array, which the recording adds to
    recorded.events.splice(0, recorded.events.length, ...recorded.events.filter(isStateEvent));
  } else {
    // Only `when` triggers the block, whose content recorded nothing
    record(run, elementsOf(run.serverNodes));
  }
}

/**
 * Tells whether an event recorded tells the state of its target, which stays, rather than an action of the user: the
 * click of a checkbox or of a radio button does, since the user sees it checked and does not click it again.
 *
 * @param recorded - The event and its target.
 * @returns `true` when it does.
 */
function isStateEvent({ event, target }: RecordedEvents['events'][number]): boolean {
  return STATE_EVENTS.includes(event.type) || (event.type === 'click' && target instanceof HTMLInputElement && (target.type === 'checkbox' || target.type === 'radio'));
}

/**
 * Makes the content of a block adopt the nodes of the server, then replays the events recorded on them. A content
 * throwing is reported as an uncaught error (see `reportError`), as the browser reports the one of a listener: the
 * recording stops all the same, so the events reach their listeners again, the ones recorded replayed.
 *
 * @param run - The block.
 */
function adopt(run: HydrateRun): void {
  const { parentNode, parentContext, serverNodes, nodeBlock } = run;
  run.hydrated = true;
  run.unlisten?.();
  try {
    enableStaleRemoval();
    const claim = new ClaimNodes(hostOf(parentNode), true);
    claim.startAt(parentNode, serverNodes[0] ?? nodeBlock.anchor);
    // Without anchor, last of its parent: what follows the nodes of the server was appended by other code since
    const end = nodeBlock.anchor ?? membersOf(serverNodes.at(-1))?.nextSibling ?? null;
    const content = show(run, claim);
    claim.close(parentNode, nodeBlock, end);
    // The hydration of the content is over: it gets its nodes as the component holding it does
    setNodeStrategy(content, getNodeStrategy(parentContext));
  } catch (error) {
    setAdopted(null);
    reportError(error);
  }

  // Hydrated: the block keeps neither the nodes of the server nor the events recorded, and its context no longer holds it
  run.serverNodes = NO_NODES;
  removeCleanup(parentContext, run);
  const { recorded } = run;
  if (recorded) {
    run.recorded = undefined;
    removeCleanup(parentContext, recorded.stop);
    replayEvents(recorded);
  }
}

/**
 * Creates the scope owning the nodes the server rendered for the content of a block until the content adopts them, held
 * by the container of the block, of the exact size of the nodes: the context removes them, and the row of a
 * `@for` moves them, as the nodes of the content.
 *
 * N.B. Deliberate, to save memory: the nodes of the server, whose number only the runtime knows, get a scope of their
 * own, removed once adopted, instead of slots of the scope holding the block, which the compiler sizes for the nodes it
 * renders. Do not track them in that scope.
 *
 * @param parentNode - The node the block is rendered into.
 * @param parentContext - The context holding the block.
 * @param serverNodes - The nodes the server rendered.
 * @returns The scope.
 */
function holdServerNodes(parentNode: Node, parentContext: _Context, serverNodes: readonly Node[]): _Context {
  const holder = _scope(parentContext, { size: HEADER + serverNodes.length, nodes: HEADER });
  for (let i = 0; i < serverNodes.length; i++) {
    trackNode(serverNodes[i], parentNode, holder, HEADER + i);
  }

  return holder;
}

/**
 * Follows a part of a streamed page swapped among the nodes of the server of a block waiting for its trigger: the nodes
 * the context holds and the triggers watch are the ones of the part from now on, its events recorded too.
 *
 * @param run - The block.
 * @param swap - What the part changed.
 */
function swapServerNodes(run: HydrateRun, { marker, removed, added }: _StreamSwap): void {
  const { serverNodes, block } = run;
  const index = serverNodes.indexOf(marker);
  if (index < 0) {
    // Inside an element of the content, or out of it
    return;
  }

  run.serverNodes = serverNodes.toSpliced(index + 1, removed.length, ...added);
  if (block.track) {
    run.parentContext[run.slot] = holdServerNodes(run.parentNode, run.parentContext, run.serverNodes);
  }

  run.recorded?.add(elementsOf(added));
  if (!run.fired) {
    disarm(run);
    arm(run, elementsOf(run.serverNodes));
  }
}

/**
 * Handles an event on the content of a block: it fires `interaction`, the one following `prefetch` too, and loads again
 * the modules that failed to load.
 *
 * @param run - The block.
 */
function interact(run: HydrateRun): void {
  if (run.failed) {
    run.failed = false;
    hydrate(run);
    return;
  }

  if (run.prefetchInteraction && !run.fired) {
    prefetchModules(run);
  }

  if (run.interaction) {
    fire(run);
  }
}

/**
 * Returns the elements among some nodes.
 *
 * @param nodes - The nodes, if any.
 * @returns The elements.
 */
function elementsOf(nodes: readonly Node[]): Element[] {
  const elements = new Array<Element>();
  if (nodes.length) {
    for (let i = 0; i < nodes.length; i++) {
      if (membersOf(nodes[i]).nodeType === Node.ELEMENT_NODE) {
        elements.push(nodes[i] as Element);
      }
    }
  }

  return elements;
}
