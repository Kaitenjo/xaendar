import { membersOf } from '@xaendar/internals/dom';
import type { NoArgsVoidFunction } from '@xaendar/types';
import { _EVENT_CONTRACT_KEY, _HYDRATE_ATTRIBUTE, _RECORDED_EVENTS, _REPLAYED_KEY, _SUBMIT_ATTRIBUTE, COMPONENT, WAITS_FOR_HYDRATION } from '../../costants';
import { ArmedTriggers } from '../../models/armed-triggers/armed-triggers';
import type { _Context } from '../../types/context.type';
import type { _ContractEvent } from '../../types/event-contract.type';
import type { HydrateTrigger } from '../../types/hydrate-trigger.type';
import type { RecordedEvents } from '../../types/recorded-events.type';
import type { ListenerTriggerHandle } from '../../types/triggers/listener-trigger-handle.type';
import type { ScheduledTriggerHandle } from '../../types/triggers/scheduled-trigger-handle.type';
import type { TriggerHandle } from '../../types/triggers/trigger-handle.type';
import type { TriggerList } from '../../types/triggers/trigger-list.type';
import type { Trigger } from '../../types/triggers/trigger.type';
import type { UseTriggerHandle } from '../../types/triggers/use-trigger-handle.type';
import type { VisibleTriggerHandle } from '../../types/triggers/visible-trigger-handle.type';
import type { VisibleWatch } from '../../types/triggers/visible-watch.type';
import { DEV_MODE } from '../dev-mode/dev-mode.util';
import { HYDRATION } from '../hydration-flag/hydration-flag.util';
import { reportError } from '../report-error/report-error.util';
import { enableStaleRemoval } from '../stale-attributes/stale-attributes.util';
import { onStreamSwap } from '../stream-parts/stream-parts.util';

/**
 * The events firing the `hover` trigger: the pointer moving over an element, and the focus entering it, for the users
 * of the keyboard.
 */
const HOVER_EVENTS: readonly string[] = ['mouseover', 'focusin'];

/**
 * The events using an element of a `@placeholder` (see {@link whenUsed}): the ones ending what the user does with it,
 * and the keys, for an element giving no `click` for them.
 */
const USE_EVENTS: readonly string[] = ['click', 'input', 'change', 'submit', 'keydown', 'keyup'];

/**
 * The elements that answer the keys themselves, with a `click`, an `input`, a `change` or a `submit`.
 */
const KEY_CONTROLS = 'a[href],button,input,select,textarea,summary';

/**
 * The events recorded on the content waiting for its hydration: the interactions of the user, and the events telling
 * what the user opened or closed (a `<details>`, a popover, a `<dialog>`), which the browser dispatches once.
 */
const WAITING_EVENTS: readonly string[] = /* @__PURE__ */ _RECORDED_EVENTS.concat('toggle', 'close');

/**
 * The events of {@link WAITING_EVENTS} that may never leave the shadow root they happen in: the ones that are not
 * `composed`, and the ones of the focus, which stop there when it moves between two elements of that root. The others
 * of the user reach the content from the outside, before the shadow roots it holds.
 */
const SHADOW_EVENTS: readonly string[] = ['change', 'submit', 'focusin', 'focusout', 'toggle', 'close'];

/**
 * The events recorded on the elements of components waiting for the trigger their `@WebComponent` declares, replayed
 * once they are hydrated (see {@link deferElementHydration}).
 */
const elementEvents = new WeakMap<Element, RecordedEvents>();

/**
 * The triggers armed for the elements of components waiting for the trigger their `@WebComponent` declares, disarmed
 * when the element leaves the page before it fires (see {@link cancelElementHydration}): a `visible` one would keep the
 * element observed, and the element held, for good.
 */
const elementTriggers = new WeakMap<Element, ArmedTriggers<NoArgsVoidFunction>>();

/**
 * What makes the element of a component wait for its trigger ({@link waitForTrigger}), `null` until
 * {@link _enableHydrateTriggers} installs it.
 *
 * N.B. Deliberate, to keep the bundle small: every component of an application rendered on the server calls
 * {@link deferElementHydration}, which names neither the triggers nor the recording of the events, some 5 KB only the
 * components declaring `hydrate` need. Do not call them from there.
 */
let waitForElementTrigger: typeof waitForTrigger | null = null;

/**
 * The top elements of the content of the `@hydrate (never)` blocks, which stays plain HTML: the components it holds
 * wait to hydrate for good, and an event going through them is replayed to the listeners outside (see
 * {@link keepInert}).
 */
const inertElements = new WeakSet<EventTarget>();

/**
 * The events the contract recorded before the runtime was there, in the order they happened, that nothing replayed yet.
 */
let contractEvents: _ContractEvent[] | undefined;

/**
 * Whether the replay of the events of the contract is scheduled (see {@link replayContractEvents}).
 */
let replayScheduled = false;

/**
 * The lists of triggers waiting for the browser to be idle, in the order they started waiting (see {@link whenIdle}).
 *
 * N.B. Deliberate, to save memory: one callback of the browser fires them all, in turn while it stays idle, instead of
 * a callback, a closure and a request of the browser for each block waiting, as a template rendering thousands of
 * `@defer` without triggers starts. Do not request a callback per list.
 */
const idleLists = new Set<TriggerList>();

/**
 * The request of the callback firing {@link idleLists}, `undefined` while none is pending.
 */
let idleRequest: number | undefined;

/**
 * What disarms a trigger waiting for the browser to be idle: the list leaves the ones waiting. Shared by every list,
 * since it holds nothing of its own.
 */
const IDLE_HANDLE: TriggerHandle = /* @__PURE__ */ Object.freeze({ disarm: disarmIdle });

/**
 * The observer shared by the `visible` triggers declaring no options, `undefined` while none of them watches.
 *
 * N.B. Deliberate, to save memory: the blocks waiting to enter the viewport share one `IntersectionObserver` for each
 * options object, a constant of their template, instead of one each, which cost every block an observer in the browser
 * and its callback. An observer watching nothing is disconnected and dropped. Do not create an observer per block.
 */
let defaultWatch: VisibleWatch | undefined;

/**
 * The observers shared by the `visible` triggers declaring options, by their options object (see {@link defaultWatch}).
 */
const optionWatches = new WeakMap<IntersectionObserverInit, VisibleWatch>();

/**
 * The shared observers by their `IntersectionObserver`, which its callback is told: so that the callback is a function
 * of the module.
 */
const observerWatches = new WeakMap<IntersectionObserver, VisibleWatch>();

/**
 * Arms the triggers of content waiting to be rendered or hydrated: `fire` runs once, with `argument`, when the first of
 * them fires. `load` fires once the code rendering the page is done, `idle` when the browser is idle (after a timeout
 * where `requestIdleCallback` is missing), at the latest once the time it declares has passed, `timer` once its time has
 * passed, `visible` when one of the elements enters the viewport, observed with the options it declares, `interaction`
 * at the first event on one of them, once the listeners of the element and of the ones it holds have handled it (the one
 * of a `@defer` watching its own `@placeholder` waits for more, see {@link whenUsed}), `hover` when the pointer moves
 * over one of them or the focus enters it, before any listener. A trigger naming the element it watches watches that one
 * in place of the elements. The element a trigger names, and the options of `visible` when an expression computes them,
 * are read now, calling the functions of the module of the template with the component and the context of the scope
 * holding the block.
 *
 * N.B. Deliberate, to save memory: `fire` is a function of a module receiving its argument, the block waiting, and the
 * result is the object holding both (see `ArmedTriggers`), instead of closures capturing the block. Do not pass a
 * closure created for each block.
 *
 * @template Argument - What `fire` receives.
 * @param triggers - The triggers.
 * @param elements - The elements `visible`, `interaction` and `hover` watch, unless they name the element to watch: kept
 *   while the triggers are armed.
 * @param fire - Runs when a trigger fires: a function of a module.
 * @param argument - What `fire` receives.
 * @param context - The context of the scope holding the block, which the triggers naming an element read: given by a
 *   `@defer` or a `@hydrate`, whose triggers are written in the template.
 * @returns The triggers armed, which `disarm()` disarms.
 */
export function armTriggers<Argument>(triggers: readonly Trigger[], elements: readonly Element[], fire: (argument: Argument) => void, argument: Argument, context?: _Context): ArmedTriggers<Argument> {
  const armed = new ArmedTriggers(fire, argument);
  for (let i = 0; i < triggers.length; i++) {
    armTrigger(triggers[i], elements, armed, context);
  }

  return armed;
}

/**
 * Turns the triggers watching the elements of their block into `idle` when there are none to watch (see {@link toIdle}).
 *
 * @param triggers - The triggers.
 * @param elements - The elements of the block.
 * @returns The triggers to arm.
 */
export function watchedTriggers(triggers: readonly Trigger[], elements: readonly Element[]): readonly Trigger[] {
  return elements.length ? triggers : triggers.map(toIdle);
}

/**
 * Returns the trigger to wait for in place of one watching the elements of its block, `visible`, `interaction` or
 * `hover` without an element it names, where there are none to watch: `idle`.
 *
 * @param trigger - The trigger.
 * @returns The trigger to wait for.
 */
export function toIdle(trigger: Trigger): Trigger {
  if (typeof trigger !== 'string') {
    return trigger.kind === 'idle' || trigger.kind === 'timer' || trigger.target ? trigger : 'idle';
  }

  switch (trigger) {
    case 'visible':
    case 'interaction':
    case 'hover':
      return 'idle';

    default:
      return trigger;
  }
}

/**
 * Records the events on content rendered on the server that waits for its hydration: each one is stopped, so that the
 * content, inert, handles none, and a `submit` a template listens to, whose form the server marks with
 * `_SUBMIT_ATTRIBUTE` as the event contract reads it, is prevented, which would leave the page. A `submit` of a plain
 * form is left alone: it submits, as it does without the runtime. Once the content is hydrated, the events are replayed
 * on their targets (see {@link replayEvents}).
 *
 * The events are recorded on the shadow roots of the components the content holds too, at any depth, as the event
 * contract does: `change` and `submit` are not `composed`, so inside a shadow root they stop there and never reach the
 * elements of the content.
 *
 * The ones the event contract recorded on the targets before the runtime was there come first, in their order: nothing
 * can fire a trigger before the runtime is there, so the caller finds them in the events it gets, and fires `interaction`
 * for them (see {@link isInteraction}). `onEvent` runs only for the interactions that follow.
 *
 * @param elements - The elements of the content, or the element of a component.
 * @param onEvent - Runs at each interaction recorded.
 * @returns The events recorded, and the function stopping the recording.
 */
export function recordEvents(elements: readonly Element[], onEvent: NoArgsVoidFunction): RecordedEvents {
  const events: RecordedEvents['events'] = [];
  const targets = new Array<EventTarget>();
  for (let i = 0; i < elements.length; i++) {
    targets.push(elements[i]);
    addShadowRoots(elements[i], targets);
  }

  const taken = takeContractEvents(targets);
  if (taken?.length) {
    for (let i = 0; i < taken.length; i++) {
      events.push(taken[i]);
    }
  }

  const record = (event: Event) => {
    const path = event.composedPath();
    const submit = event.type === 'submit';
    if (submit && !path.some(isSubmitListened)) {
      return;
    }

    event.stopImmediatePropagation();
    if (submit) {
      event.preventDefault();
    }

    const recorded = { event, target: path[0] };
    events.push(recorded);
    if (isInteraction(recorded)) {
      onEvent();
    }
  };
  const stop = listen(targets, record);
  const add = (added: readonly Element[]) => {
    const roots = new Array<EventTarget>();
    for (let i = 0; i < added.length; i++) {
      roots.push(added[i]);
      addShadowRoots(added[i], roots);
    }

    // `stop` reads the targets once called
    targets.push(...roots);
    listen(roots, record);
  };
  // A part of a streamed page swapped inside the content: the `change` and `submit` of its shadow roots stop there
  const unlisten = onStreamSwap(({ marker, added }) => {
    if (targets.includes(marker.getRootNode()) || elements.some(element => membersOf(element).contains(marker))) {
      add(added.filter(node => node instanceof Element) as Element[]);
    }
  });

  return {
    events,
    add,
    stop: () => {
      stop();
      unlisten?.();
    }
  };
}

/**
 * Tells whether an event recorded is an interaction of the user, which fires the `interaction` trigger: the `toggle` of
 * a `<details open>` comes as the parser reads it, and the event contract records any event the templates listen to.
 *
 * @param recorded - The event.
 * @returns `true` when it is one.
 */
export function isInteraction({ event }: RecordedEvents['events'][number]): boolean {
  return _RECORDED_EVENTS.includes(event.type);
}

/**
 * Adds the shadow roots of an element and of the elements it holds, at any depth, those of their shadow roots included.
 *
 * @param parent - The element, or a shadow root.
 * @param roots - The shadow roots found.
 */
function addShadowRoots(parent: Element | ShadowRoot, roots: EventTarget[]): void {
  // A walker reads the tree itself: a `<form>` gives in place of its members, as `children`, its fields of the same names
  const walker = document.createTreeWalker(parent, NodeFilter.SHOW_ELEMENT);
  for (let node: Node | null = parent; node; node = walker.nextNode()) {
    const { shadowRoot } = membersOf(node as Element);
    if (shadowRoot) {
      roots.push(shadowRoot);
      addShadowRoots(shadowRoot, roots);
    }
  }
}

/**
 * Tells whether a node of the path of a `submit` is the form a template listens to, as the server marks it.
 *
 * @param node - The node.
 * @returns `true` when it holds `_SUBMIT_ATTRIBUTE`.
 */
function isSubmitListened(node: EventTarget): boolean {
  return node instanceof Element && membersOf(node).hasAttribute(_SUBMIT_ATTRIBUTE);
}

/**
 * Stops recording events and replays the ones recorded, in order, on their targets still in the document, each one once
 * the bindings the one before changed are written (see {@link replayNext}): the first one in a microtask too, after the
 * ones in which the blocks just hydrated arm their triggers, so that the click hydrating the `@placeholder` of a
 * `@defer (interaction)` shows its content. Each one is dispatched again as a new event of the same kind, its default
 * action prevented, since the browser already performed the one of the event recorded, and marked with `_REPLAYED_KEY`.
 *
 * @param recorded - The events recorded.
 */
export function replayEvents(recorded: RecordedEvents): void {
  recorded.stop();
  if (recorded.events.length) {
    queueMicrotask(() => replayNext(recorded.events));
  }
}

/**
 * Replays the first event of a list, taken out of it, then the others, each in a microtask of its own: the effects the
 * listeners of an event schedule run before the next one, as between two events of a user. A button its first click
 * disables gets no other click.
 *
 * @param events - The events, one at least.
 */
function replayNext(events: RecordedEvents['events']): void {
  try {
    replayEvent(events.shift()!);
  } finally {
    if (events.length) {
      queueMicrotask(() => replayNext(events));
    }
  }
}

/**
 * Replays, once the code hydrating the page in this tick is done, the events the contract recorded that nothing replayed
 * yet: at the end of a hydration, so that the listeners of the components holding a target are all bound, and one
 * microtask later, once the blocks hydrated in this tick, the ones after the component calling it included, armed their
 * triggers, as {@link replayEvents} waits for them. They are dispatched in the order they happened, each once the bindings
 * the one before changed are written; the ones on a node that no longer exists are dropped, and the ones going through an
 * element still waiting to hydrate stay until it does.
 *
 * Stops the contract: from now on the listeners of the components, and the recording of what waits for a trigger, see the
 * events. Does nothing in a page without the contract, such as one rendered in the browser.
 */
export function replayContractEvents(): void {
  if (!replayScheduled && takeContractEvents()?.length) {
    replayScheduled = true;
    queueMicrotask(() => queueMicrotask(replayReadyEvents));
  }
}

/**
 * Installs what makes the elements of the components wait for the trigger their `@WebComponent` declares
 * (`ssr: { hydrate }`). `@xaendar/build-tools` writes a call to it at the top of the modules of the components declaring
 * one, before their classes, and of the templates importing one with `@import lazy`, so that the other applications do not
 * bundle it; a component compiled in any other way, as in a spec of the framework, calls it itself. Installs nothing in an application not rendered on the server, which may
 * use a library declaring some.
 */
export function _enableHydrateTriggers(): void {
  if (HYDRATION) {
    waitForElementTrigger = waitForTrigger;
    enableStaleRemoval();
  }
}

/**
 * Defers the hydration of the element of a component rendered on the server until the trigger its `@WebComponent`
 * declares fires, written by the server into the attribute `data-xd-hydrate` (see {@link waitForTrigger}). An element
 * declaring `never` waits for good, with no event recorded: recording would stop them, and it stays plain HTML.
 *
 * An element whose class is not defined yet waits too, its events recorded until the class arrives: the module of the
 * template importing it with `@import lazy` installs what waits.
 *
 * @param element - The element.
 * @param start - Starts the hydration of the element.
 * @returns `true` when the element waits for its trigger, `false` when it declares none, or nothing installed what waits
 *   for it (see {@link _enableHydrateTriggers}).
 */
export function deferElementHydration(element: Element, start: NoArgsVoidFunction): boolean {
  const trigger = membersOf(element).getAttribute(_HYDRATE_ATTRIBUTE) as HydrateTrigger | null;
  if (!trigger || trigger === 'never') {
    return !!trigger;
  }

  if (waitForElementTrigger) {
    waitForElementTrigger(element, trigger, start);
    return true;
  }

  if (DEV_MODE && WAITS_FOR_HYDRATION in element) {
    console.warn(`Xaendar: <${membersOf(element).localName}> declares ssr: { hydrate: '${trigger}' }, but nothing installed what waits for it, so it hydrates at once: compile the .xd.component.ts file declaring it with the CLI, or with xaendarPlugin of @xaendar/build-tools`);
  }

  return false;
}

/**
 * Makes the element of a component wait for its trigger: the events on the element, and on its shadow root, are recorded
 * meanwhile. When the trigger fires, the attribute is removed and `start` runs; the events are replayed once the
 * component is hydrated (see {@link replayElementEvents}).
 *
 * An element connected again while it waits keeps waiting for the trigger armed the first time.
 *
 * @param element - The element.
 * @param trigger - The trigger, any but `never`.
 * @param start - Starts the hydration of the element.
 */
function waitForTrigger(element: Element, trigger: HydrateTrigger, start: NoArgsVoidFunction): void {
  if (elementEvents.has(element)) {
    return;
  }

  const interaction = trigger === 'interaction';
  // Armed before the events are recorded, so that `hover` sees the focus entering the element before it is stopped
  const armed: ArmedTriggers<NoArgsVoidFunction> | undefined = interaction ? undefined : armTriggers([trigger], [element], call, () => hydrateElement(element, start, armed));
  const recorded = recordEvents([element], () => interaction && hydrateElement(element, start, armed));
  elementEvents.set(element, recorded);
  if (armed) {
    elementTriggers.set(element, armed);
  }

  // Fired once the element has done connecting: what the contract recorded was an interaction too
  if (interaction && recorded.events.some(isInteraction)) {
    queueMicrotask(() => hydrateElement(element, start, armed));
  }
}

/**
 * Starts the hydration of the element of a component waiting for its trigger, the first time the trigger fires: the
 * element no longer declares it then.
 *
 * @param element - The element.
 * @param start - Starts the hydration of the element.
 * @param armed - The trigger armed, `undefined` for `interaction`, fired by the events recorded.
 */
function hydrateElement(element: Element, start: NoArgsVoidFunction, armed: ArmedTriggers<NoArgsVoidFunction> | undefined): void {
  const members = membersOf(element);
  if (members.hasAttribute(_HYDRATE_ATTRIBUTE)) {
    armed?.disarm();
    elementTriggers.delete(element);
    members.removeAttribute(_HYDRATE_ATTRIBUTE);
    start();
  }
}

/**
 * Stops waiting for the trigger of an element its component left before it fired (see {@link deferElementHydration}):
 * its triggers are disarmed and its events no longer recorded, the ones recorded dropped. Inserted again, the element
 * waits for its trigger again. Once the trigger fired, nothing changes: the events recorded wait to be replayed.
 *
 * @param element - The element.
 */
export function cancelElementHydration(element: Element): void {
  const recorded = elementEvents.get(element);
  // Once its trigger fired, the events recorded wait for its hydration to replay them
  if (recorded && membersOf(element).hasAttribute(_HYDRATE_ATTRIBUTE)) {
    elementTriggers.get(element)?.disarm();
    elementTriggers.delete(element);
    elementEvents.delete(element);
    recorded.stop();
  }
}

/**
 * Calls a function: what the triggers armed for an element run, their argument being the function starting its
 * hydration.
 *
 * @param callback - The function.
 */
function call(callback: NoArgsVoidFunction): void {
  callback();
}

/**
 * Replays the events recorded on the element of a component while it waited for its trigger (see
 * {@link deferElementHydration}), once it is hydrated.
 *
 * @param element - The element.
 */
export function replayElementEvents(element: Element): void {
  const recorded = elementEvents.get(element);
  if (recorded) {
    elementEvents.delete(element);
    replayEvents(recorded);
  }
}

/**
 * Tells whether the element of a component waited for the trigger its `@WebComponent` declares, until it is hydrated
 * (see {@link deferElementHydration}).
 *
 * @param element - The element.
 * @returns `true` from when it starts waiting until its events are replayed.
 */
export function waitedForTrigger(element: Element): boolean {
  return elementEvents.has(element);
}

/**
 * Replays an event on its target, if it still exists and is no control disabled since, as a new event of the same kind, its default action prevented,
 * since the browser already performed the one of the event recorded, and marked with `_REPLAYED_KEY`, so that a
 * listener tells this prevention from another listener's.
 *
 * The browser toggles a checkbox before the listeners of its click run, and back once the click is prevented: it is
 * dispatched on the checkbox turned the other way round, so that the listeners read the state the user gave it, which it
 * holds in the end whatever they do.
 *
 * @param recorded - The event and its target.
 */
function replayEvent({ event, target }: RecordedEvents['events'][number]): void {
  const members = membersOf(target);
  if ((members as Node).isConnected && !isDisabled(event, target)) {
    const replayed = recreateEvent(event);
    Object.defineProperty(replayed, _REPLAYED_KEY, { value: true });
    members.addEventListener(event.type, preventDefault, { capture: true, once: true });
    // Only a `MouseEvent` toggles it
    if (event.type === 'click' && replayed instanceof MouseEvent && target instanceof HTMLInputElement && target.type === 'checkbox') {
      const { checked } = target;
      target.checked = !checked;
      target.dispatchEvent(replayed);
      target.checked = checked;
    } else {
      members.dispatchEvent(replayed);
    }
  }
}

/**
 * Tells whether an event is the click of a control now disabled, or the `submit` of one: the browser gives neither.
 *
 * @param event - The event recorded.
 * @param target - Its target.
 * @returns `true` when the browser would not dispatch it.
 */
function isDisabled(event: Event, target: EventTarget): boolean {
  let control: Element | null | undefined;
  if (event.type === 'submit') {
    control = (event as SubmitEvent).submitter;
  } else if (event.type === 'click' && target instanceof Element) {
    control = membersOf(target).closest('button,input,select,textarea');
  }

  return !!control?.matches(':disabled');
}

/**
 * Creates an event of the same kind as one recorded, with its fields: an event whose class the runtime cannot construct
 * so (no constructor, as `TouchEvent` in WebKit, or one taking other arguments, as a class of an application may) is
 * replayed as an `Event` of its type, with the fields an `Event` takes, rather than stopping the replay of the others.
 *
 * @param event - The event recorded.
 * @returns The event to dispatch.
 */
function recreateEvent(event: Event): Event {
  try {
    return new (event.constructor as typeof Event)(event.type, event);
  } catch {
    return new Event(event.type, event);
  }
}

/**
 * Replays the first event of the contract whose path holds no element waiting to hydrate, then the next one in a
 * microtask of its own (see {@link replayNext}), until the ones left all wait.
 */
function replayReadyEvents(): void {
  // read again at each event: the one before may have hydrated a component, or made one take the events on it
  const events = contractEvents!;
  const index = events.findIndex(({ path }) => !waitsAround(path));
  if (index < 0) {
    replayScheduled = false;
    // Nothing left to replay: the events and the nodes of their paths are released
    if (!events.length) {
      contractEvents = undefined;
    }

    return;
  }

  try {
    replayEvent(events.splice(index, 1)[0]);
  } finally {
    // after the effects its listeners scheduled
    queueMicrotask(replayReadyEvents);
  }
}

/**
 * Tells whether an element the path of an event goes through, or holding the shadow root the path of an event that is
 * not `composed` stops at, still waits to hydrate: the components holding that shadow root are not on the path.
 *
 * @param path - The path of the event.
 * @returns `true` when one waits.
 */
function waitsAround(path: readonly EventTarget[]): boolean {
  let waits = false;
  for (let i = 0; i < path.length; i++) {
    waits = waitsOutside(path[i], waits);
  }

  for (let node = (path.at(-1) as Partial<ShadowRoot>).host as Node | undefined; node; node = membersOf(node).parentNode ?? (node as Partial<ShadowRoot>).host) {
    waits = waitsOutside(node, waits);
  }

  return waits;
}

/**
 * Tells, walking up the nodes around an event from its target, whether one of them waits to hydrate: an element that
 * stays plain HTML for good (the content of a `@hydrate (never)` block, an element declaring `never`) forgets the ones
 * inside it, which wait for good too, while the listeners outside it are hydrated or will be.
 *
 * @param node - The node reached.
 * @param waits - Whether one of the nodes inside it waits.
 * @returns `true` when one waits, up to this node.
 */
function waitsOutside(node: EventTarget, waits: boolean): boolean {
  return !inertElements.has(node) && (membersOf(node) as Partial<Element>).getAttribute?.(_HYDRATE_ATTRIBUTE) !== 'never'
    && (waits || waitsForHydration(node));
}

/**
 * Keeps the elements of the content of a `@hydrate (never)` block as plain HTML for good: the events of the contract
 * going through the components they hold, which never hydrate, are replayed to the listeners outside them, as the same
 * events would reach them once the page is hydrated.
 *
 * @param elements - The top elements of the content.
 */
export function keepInert(elements: readonly Element[]): void {
  for (let i = 0; i < elements.length; i++) {
    inertElements.add(elements[i]);
  }
}

/**
 * Tells whether a node of the path of an event is an element still waiting to hydrate.
 *
 * @param node - The node.
 * @returns `true` when it waits.
 */
function waitsForHydration(node: EventTarget): boolean {
  return !!(node as Partial<Record<typeof WAITS_FOR_HYDRATION, () => boolean>>)[WAITS_FOR_HYDRATION]?.();
}

/**
 * Stops the event contract, the first time the runtime needs it, and returns the events it recorded: a listener left on
 * the document would record again what the components now handle, replaying it twice.
 *
 * @param targets - The nodes to take the events of, removed from the ones left: all of them, without it.
 * @returns The events, `undefined` when there is none.
 */
function takeContractEvents(targets?: readonly EventTarget[]): _ContractEvent[] | undefined {
  const contract = window[_EVENT_CONTRACT_KEY];
  if (contract) {
    delete window[_EVENT_CONTRACT_KEY];
    for (let i = 0; i < contract.stops.length; i++) {
      contract.stops[i]();
    }

    contractEvents = contract.events;
  }

  if (!targets || !contractEvents?.length) {
    return contractEvents;
  }

  const taken = contractEvents.filter(event => isOnTargets(event, targets));
  contractEvents = contractEvents.filter(event => !isOnTargets(event, targets));
  return taken;
}

/**
 * Tells whether an event of the contract happened on some nodes.
 *
 * @param event - The event.
 * @param targets - The nodes.
 * @returns `true` when one of the nodes is on the path of the event.
 */
function isOnTargets({ path }: _ContractEvent, targets: readonly EventTarget[]): boolean {
  return targets.some(target => path.includes(target));
}

/**
 * Fires a list of triggers once the user uses one of some elements the list is about to remove: the `interaction` of a
 * `@defer` watching its own `@placeholder`. The focus is no use of an element, nor is a key it answers with a `click`:
 * the button pressed would be removed before its `click`, and the focus lost by who goes through the page with Tab. The
 * list fires in a task of its own, once the browser has given every event of the same gesture to the listeners of the
 * elements: the `change` of a checkbox and the `submit` of a form follow the `click`, and never come to an element
 * removed. It listens in the capture phase, so that a listener stopping the event does not keep the content from coming.
 *
 * @param targets - The elements.
 * @param list - The list.
 * @returns What removes the listeners.
 */
export function whenUsed(targets: readonly Element[], list: TriggerList): UseTriggerHandle {
  const handle: UseTriggerHandle = { targets, list, handleEvent: fireUsed, disarm: disarmUsed };
  for (let i = 0; i < targets.length; i++) {
    for (let j = 0; j < USE_EVENTS.length; j++) {
      membersOf(targets[i]).addEventListener(USE_EVENTS[j], handle, true);
    }
  }

  return handle;
}

/**
 * Fires the list of a trigger at an event using one of its elements (see {@link whenUsed}): the listener of the trigger.
 * An event on a component still waiting to hydrate, which records it, is passed over: it comes again, replayed.
 *
 * @param this - The trigger.
 * @param event - The event.
 */
function fireUsed(this: UseTriggerHandle, event: Event): void {
  if (HYDRATION && waitsAround(event.composedPath())) {
    return;
  }

  if (!event.type.startsWith('key') || isKeyUse(event as KeyboardEvent)) {
    this.list.add(whenTimer(this.list, 0));
  }
}

/**
 * Tells whether a key uses the element it is pressed on: Enter as it goes down or Space as it comes up, as a button
 * answers them, unless the element answers them itself. The element is read inside the shadow roots, where the button of
 * a component is.
 *
 * @param event - The event of the key.
 * @returns `true` when it does.
 */
function isKeyUse(event: KeyboardEvent): boolean {
  const target = membersOf(event.composedPath()[0] as HTMLElement);
  return event.key === (event.type === 'keydown' ? 'Enter' : ' ') && !target.isContentEditable && !target.matches(KEY_CONTROLS);
}

/**
 * Removes the listeners of a trigger waiting for its elements to be used (see {@link whenUsed}).
 *
 * @param this - The trigger.
 */
function disarmUsed(this: UseTriggerHandle): void {
  const { targets } = this;
  for (let i = 0; i < targets.length; i++) {
    for (let j = 0; j < USE_EVENTS.length; j++) {
      membersOf(targets[i]).removeEventListener(USE_EVENTS[j], this, true);
    }
  }
}

/**
 * Arms a trigger of a list (see {@link armTriggers}), adding to the list what disarms it.
 *
 * @param trigger - The trigger.
 * @param elements - The elements a trigger watching elements watches, unless it names the element to watch.
 * @param armed - The list the trigger is armed for, fired when the trigger fires.
 * @param context - The context of the scope holding the block, which the element a trigger names, and the options of
 *   `visible` when an expression computes them, read.
 * @param options - The options of the observer of `visible`, if it declares them.
 */
export function armTrigger(trigger: Trigger, elements: readonly Element[], armed: TriggerList, context: _Context | undefined, options?: IntersectionObserverInit): void {
  if (typeof trigger !== 'string') {
    switch (trigger.kind) {
      case 'idle':
        whenIdle(armed, trigger.timeout);
        break;

      case 'timer':
        armed.add(whenTimer(armed, trigger.delay));
        break;

      default: {
        const { target, options: declared } = trigger;
        const component = context?.[COMPONENT];
        armTrigger(trigger.kind, target ? [target.call(component, context!)] : elements, armed, context, typeof declared === 'function' ? declared.call(component, context!) : declared);
      }
    }

    return;
  }

  switch (trigger) {
    case 'idle':
      whenIdle(armed);
      break;

    case 'visible':
      armed.add(whenVisible(boxesOf(elements), armed, options));
      break;

    // In the bubbling phase, so that the listeners of the elements handle the event first
    case 'interaction':
      armed.add(whenEvent(elements, armed, false, _RECORDED_EVENTS));
      break;

    // In the capture phase, before the recording of the events of content waiting for its hydration stops them
    case 'hover':
      armed.add(whenEvent(elements, armed, true, HOVER_EVENTS));
      break;

    // Once the code running now is done
    default:
      armed.add(whenTimer(armed, 0));
  }
}

/**
 * Fires a list of triggers: what a timer runs, or a list whose triggers belong to another one, with the list as its
 * argument, so that no closure is created for it.
 *
 * @param armed - The list.
 */
export function fireArmed(armed: TriggerList): void {
  armed.fire();
}

/**
 * Fires a list of triggers once a time has passed.
 *
 * @param armed - The list.
 * @param delay - The time, in milliseconds.
 * @returns What clears the timer.
 */
function whenTimer(armed: TriggerList, delay: number): ScheduledTriggerHandle {
  return { id: setTimeout(fireArmed, delay, armed), disarm: disarmTimer };
}

/**
 * Clears the timer of a trigger (see `ScheduledTriggerHandle`).
 *
 * @param this - What disarms the trigger.
 */
function disarmTimer(this: ScheduledTriggerHandle): void {
  clearTimeout(this.id);
}

/**
 * Fires a list of triggers when the browser is idle, at the latest once a time has passed, or once the code running now
 * is done where `requestIdleCallback` is missing: the list joins the ones waiting (see {@link idleLists}), fired by a
 * single callback of the browser, and a timer fires it at the latest.
 *
 * @param armed - The list, which what disarms the trigger is added to.
 * @param timeout - The longest time to wait, in milliseconds, if any.
 */
function whenIdle(armed: TriggerList, timeout?: number): void {
  if (typeof requestIdleCallback !== 'function') {
    armed.add(whenTimer(armed, 0));
    return;
  }

  idleLists.add(armed);
  idleRequest ??= requestIdleCallback(fireIdle);
  armed.add(IDLE_HANDLE);
  if (timeout !== undefined) {
    armed.add(whenTimer(armed, timeout));
  }
}

/**
 * Fires the lists of triggers waiting for the browser to be idle, in the order they started waiting, while it stays
 * idle: the ones left wait for the next time it is. An error one of them throws leaves the others waiting.
 *
 * @param deadline - How long the browser stays idle.
 */
function fireIdle(deadline: IdleDeadline): void {
  idleRequest = undefined;
  try {
    for (const armed of idleLists) {
      // Firing the list disarms it, which takes it out of the ones waiting
      armed.fire();
      if (deadline.timeRemaining() <= 0) {
        break;
      }
    }
  } finally {
    if (idleLists.size) {
      idleRequest = requestIdleCallback(fireIdle);
    }
  }
}

/**
 * Takes a list of triggers out of the ones waiting for the browser to be idle (see {@link IDLE_HANDLE}): the callback
 * of the browser is canceled with the last one.
 *
 * @param this - What disarms the trigger.
 * @param armed - The list.
 */
function disarmIdle(this: TriggerHandle, armed: TriggerList): void {
  if (idleLists.delete(armed) && !idleLists.size && idleRequest !== undefined) {
    cancelIdleCallback(idleRequest);
    idleRequest = undefined;
  }
}

/**
 * Fires a list of triggers when one of the elements enters the viewport: the elements are watched by the observer
 * shared by the triggers observing with the same options (see {@link defaultWatch}). An element another list already
 * watches is observed again, so that the browser tells whether it is in the viewport to this one too.
 *
 * @param elements - The elements.
 * @param armed - The list.
 * @param options - The options of the observer, if any.
 * @returns What stops watching the elements for the list.
 */
function whenVisible(elements: readonly Element[], armed: TriggerList, options?: IntersectionObserverInit): VisibleTriggerHandle {
  const watch = watchOf(options);
  const { observer, watching } = watch;
  for (let i = 0; i < elements.length; i++) {
    const element = elements[i];
    const lists = watching.get(element);
    if (lists === undefined) {
      watching.set(element, armed);
    } else {
      Array.isArray(lists) ? lists.push(armed) : watching.set(element, [lists, armed]);
      observer.unobserve(element);
    }

    observer.observe(element);
  }

  return { watch, elements, disarm: disarmVisible };
}

/**
 * Returns the elements to observe for some elements to enter the viewport: an element generating no box
 * (`display: contents`, a host whose `:host` declares it, a `<slot>`) never intersects it, so the elements rendered in
 * its place are observed instead, its shadow root's, the ones assigned to a slot, else its children.
 *
 * @param elements - The elements.
 * @returns The elements to observe: the same array when each of them has a box, or none of them stands for one.
 */
function boxesOf(elements: readonly Element[]): readonly Element[] {
  let boxes: Element[] | undefined;
  for (let i = 0; i < elements.length; i++) {
    if (getComputedStyle(elements[i]).display === 'contents') {
      addBoxes(elements[i], boxes ??= elements.slice(0, i));
    } else {
      boxes?.push(elements[i]);
    }
  }

  return boxes?.length ? boxes : elements;
}

/**
 * Adds the elements rendered in place of an element generating no box, looking into the ones generating none either.
 *
 * @param element - The element.
 * @param boxes - The elements to observe.
 */
function addBoxes(element: Element, boxes: Element[]): void {
  const assigned = element instanceof HTMLSlotElement ? element.assignedElements({ flatten: true }) : undefined;
  const members = membersOf(element);
  let index = 0;
  for (let child = assigned ? assigned[0] : (members.shadowRoot ?? members).firstElementChild; child; child = assigned ? assigned[++index] : membersOf(child).nextElementSibling) {
    getComputedStyle(child).display === 'contents' ? addBoxes(child, boxes) : boxes.push(child);
  }
}

/**
 * Returns the observer shared by the `visible` triggers observing with some options, creating it for the first one.
 *
 * @param options - The options, `undefined` for the triggers declaring none.
 * @returns The observer, with what its elements fire.
 */
function watchOf(options: IntersectionObserverInit | undefined): VisibleWatch {
  let watch = options ? optionWatches.get(options) : defaultWatch;
  if (!watch) {
    watch = { observer: new IntersectionObserver(fireVisible, options), options, watching: new Map() };
    observerWatches.set(watch.observer, watch);
    options ? optionWatches.set(options, watch) : defaultWatch = watch;
  }

  return watch;
}

/**
 * Fires the lists of triggers watching the elements that entered the viewport: the callback of the shared observers.
 * An error one of them throws is reported, the others firing all the same (see {@link fireReporting}).
 *
 * @param entries - The elements whose intersection with the viewport changed.
 * @param observer - The observer telling of them.
 */
function fireVisible(entries: IntersectionObserverEntry[], observer: IntersectionObserver): void {
  const watching = observerWatches.get(observer)?.watching;
  for (let i = 0; i < entries.length; i++) {
    const lists = entries[i].isIntersecting ? watching?.get(entries[i].target) : undefined;
    if (Array.isArray(lists)) {
      // Firing a list takes it out of the ones of its elements: they are read from a copy
      const firing = lists.slice();
      for (let j = 0; j < firing.length; j++) {
        fireReporting(firing[j]);
      }
    } else if (lists) {
      fireReporting(lists);
    }
  }
}

/**
 * Fires a list of triggers among others the browser reports at once, reporting what its content throws: the elements
 * in the viewport when the page loads come in one callback, whose other lists would never fire, the observer telling
 * of them only once their intersection changes again.
 *
 * @param armed - The list.
 */
function fireReporting(armed: TriggerList): void {
  try {
    armed.fire();
  } catch (error) {
    reportError(error);
  }
}

/**
 * Stops watching the elements of a `visible` trigger for its list (see `VisibleTriggerHandle`): an element no other
 * list watches is no longer observed, and an observer watching nothing is disconnected and dropped.
 *
 * @param this - What disarms the trigger.
 * @param armed - The list.
 */
function disarmVisible(this: VisibleTriggerHandle, armed: TriggerList): void {
  const { watch, elements } = this;
  const { observer, watching, options } = watch;
  for (let i = 0; i < elements.length; i++) {
    const element = elements[i];
    const lists = watching.get(element);
    if (Array.isArray(lists)) {
      // The last list left is kept as it is, as the first one is
      lists.length === 2 ? watching.set(element, lists[1 - lists.indexOf(armed)]) : lists.splice(lists.indexOf(armed), 1);
    } else {
      watching.delete(element);
      observer.unobserve(element);
    }
  }

  if (!watching.size && observerWatches.delete(observer)) {
    observer.disconnect();
    options ? optionWatches.delete(options) : defaultWatch = undefined;
  }
}

/**
 * Fires a list of triggers at the first of some events on some nodes: the list is the listener itself (see
 * `ArmedTriggers.handleEvent`), so no function is created for it.
 *
 * @param targets - The nodes to listen on.
 * @param armed - The list.
 * @param capture - Whether to listen in the capture phase, before any listener of the content, or in the bubbling one,
 *   after them.
 * @param events - The events to listen to.
 * @returns What removes the listeners.
 */
function whenEvent(targets: readonly EventTarget[], armed: TriggerList, capture: boolean, events: readonly string[]): ListenerTriggerHandle {
  for (let i = 0; i < targets.length; i++) {
    for (let j = 0; j < events.length; j++) {
      membersOf(targets[i]).addEventListener(events[j], armed, capture);
    }
  }

  return { targets, events, capture, disarm: disarmEvents };
}

/**
 * Removes the listeners of a trigger listening to events (see `ListenerTriggerHandle`).
 *
 * @param this - What disarms the trigger.
 * @param armed - The list, which is the listener.
 */
function disarmEvents(this: ListenerTriggerHandle, armed: TriggerList): void {
  const { targets, events, capture } = this;
  for (let i = 0; i < targets.length; i++) {
    for (let j = 0; j < events.length; j++) {
      membersOf(targets[i]).removeEventListener(events[j], armed, capture);
    }
  }
}

/**
 * Listens to the events recorded on content waiting for its hydration, in the capture phase, before any listener of the
 * content: all of them on the elements, on their shadow roots only the ones that may stop there, since every listener
 * takes memory as long as the content waits.
 *
 * @param targets - The elements of the content, and the shadow roots of the components it holds.
 * @param listener - The listener.
 * @returns Removes the listeners.
 */
function listen(targets: readonly EventTarget[], listener: (event: Event) => void): NoArgsVoidFunction {
  for (let i = 0; i < targets.length; i++) {
    const events = waitingEventsOf(targets[i]);
    for (let j = 0; j < events.length; j++) {
      membersOf(targets[i]).addEventListener(events[j], listener, true);
    }
  }

  return () => {
    for (let i = 0; i < targets.length; i++) {
      const events = waitingEventsOf(targets[i]);
      for (let j = 0; j < events.length; j++) {
        membersOf(targets[i]).removeEventListener(events[j], listener, true);
      }
    }
  };
}

/**
 * Gives the events to listen to on a node of content waiting for its hydration.
 *
 * @param target - An element of the content, or the shadow root of a component it holds.
 * @returns The events.
 */
function waitingEventsOf(target: EventTarget): readonly string[] {
  return target instanceof ShadowRoot ? SHADOW_EVENTS : WAITING_EVENTS;
}

/**
 * Prevents the default action of an event.
 *
 * @param event - The event.
 */
function preventDefault(event: Event): void {
  event.preventDefault();
}
