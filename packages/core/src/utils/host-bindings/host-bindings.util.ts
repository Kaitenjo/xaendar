import { DIRECTIVE_ORDER, INTERNAL_BIND_HOST_ATTRIBUTES, INTERNAL_BIND_HOST_LISTENERS, INTERNAL_BIND_HOST_STYLING, INTERNAL_HOST_ATTRIBUTES, INTERNAL_HOST_LISTENERS } from '../../costants';
import { HostAttributeRun } from '../../models/host-attribute-run/host-attribute-run';
import { HostListenerRun } from '../../models/host-listener-run/host-listener-run';
import { HostStylingRun } from '../../models/host-styling-run/host-styling-run';
import { SharedHostListenerRun } from '../../models/shared-host-listener-run/shared-host-listener-run';
import { SharedHostListener } from '../../models/shared-host-listener/shared-host-listener';
import { _bindEffect } from '../../signals/binding/binding';
import type { _Context } from '../../types/context.type';
import type { EventHost } from '../../types/event/event-host.type';
import type { HostAttributeBinding } from '../../types/host/host-attribute-binding.type';
import type { HostAttributeGroups } from '../../types/host/host-attribute-groups.type';
import type { HostListenerBinding } from '../../types/host/host-listener-binding.type';
import type { StylingAttribute } from '../../types/styling/styling-attribute.type';
import type { WebComponentMetadata } from '../../types/web-component/web-component-metadata.type';
import { addCleanup } from '../context/context.util';
import { applyHostAttribute, registerHostAttributes } from '../host-attributes/host-attributes.util';
import { applyHostStyling, registerHostStyling } from '../host-styling/host-styling.util';
import { toRank } from '../source-rank/source-rank.util';

/**
 * The host attributes of each class split by what they write, computed once per list of the metadata of a class.
 */
const groupsCache = new WeakMap<readonly HostAttributeBinding[], HostAttributeGroups>();

/**
 * Adds a binding or a listener to the metadata of the class being decorated. The metadata of a subclass inherits from
 * the one of its parent class: the list of the parent is copied into the metadata of the class, so the bindings of the
 * parent stay and the ones of the class do not reach the parent. An entry the new one replaces, a parent's binding of
 * the member the class decorates again alike, which reads the override as well, takes its place: kept, the override
 * would run twice.
 *
 * @param metadata - The metadata of the class being decorated, holding the list under `key`.
 * @param key - The key of the list.
 * @param entry - The binding or the listener to add.
 * @param replaces - Tells whether the entry replaces one already in the list.
 */
export function _addHostMetadata<Key extends typeof INTERNAL_HOST_ATTRIBUTES | typeof INTERNAL_HOST_LISTENERS, Entry>(metadata: { [K in Key]?: NoInfer<Entry>[] }, key: Key, entry: Entry, replaces: (other: NoInfer<Entry>) => boolean): void {
  let entries = metadata[key];
  if (!entries || !Object.hasOwn(metadata, key)) {
    entries = entries ? entries.slice() : new Array<Entry>();
    metadata[key] = entries;
  }

  const index = entries.findIndex(replaces);
  index === -1 ? entries.push(entry) : entries[index] = entry;
}

/**
 * Identifies the member a decorator of the host is applied to, so that a subclass decorating its override replaces the
 * binding of its parent (see {@link _addHostMetadata}): by its name, or, private, by a symbol of its own. A private member
 * overrides none, and two classes of a chain can have one of the same name each.
 *
 * @param context - The context of the member decorated.
 * @returns What tells the member from the others of the chain.
 */
export function _identifyMember(context: ClassMemberDecoratorContext): string | symbol {
  return context.private ? Symbol(String(context.name)) : context.name;
}

/**
 * Binds the host element of a web component or of a custom directive as its `@HostAttribute` and `@HostListener`
 * declare, through the functions these decorators keep in the metadata of the class: the attributes
 * ({@link _bindHostAttributes}), then the classes, the style and the parts ({@link _bindHostStyling}), then the listeners
 * ({@link _bindHostListeners}). A class declaring none binds nothing.
 *
 * N.B. Deliberate, to keep the bundle small: the decorators give the functions, instead of this one calling them, so that
 * the code merging the attributes and the styling of the host, and the listeners shared on the window and the document,
 * reaches only the bundle of an application declaring them, whereas every component and directive calls this function.
 * Do not call them from here.
 *
 * @param owner - The web component or the custom directive.
 * @param element - Its host element: the component itself, or the element the directive is applied to.
 * @param context - The context the bindings live in.
 */
export function _bindHost(owner: EventHost, element: Element, context: _Context): void {
  const metadata = (owner.constructor as unknown as Record<symbol, WebComponentMetadata | undefined>)[Symbol.for('Symbol.metadata')];
  if (!metadata) {
    return;
  }

  metadata[INTERNAL_BIND_HOST_ATTRIBUTES]?.(owner, element, context, metadata);
  metadata[INTERNAL_BIND_HOST_STYLING]?.(owner, element, context, metadata);
  metadata[INTERNAL_BIND_HOST_LISTENERS]?.(owner, element, context, metadata);
}

/**
 * Binds the attributes a class declares with `@HostAttribute`, kept by the decorator in its metadata (see
 * {@link _bindHost}): each one is written inside an effect, so it is written again only when it reads a signal, as one
 * source of the attribute (see `HostAttributeRun`), merged with the other sources writing it. When the context is cleared
 * the effects are disposed and the opinions of the owner taken away, giving back the value of the sources below.
 *
 * @param owner - The web component or the custom directive.
 * @param element - Its host element.
 * @param context - The context the bindings live in.
 * @param metadata - The metadata of the class of the owner, which declares one attribute at least.
 */
export function _bindHostAttributes(owner: EventHost, element: Element, context: _Context, metadata: WebComponentMetadata): void {
  bindAttributes(owner, element, context, getGroups(metadata)!.attributes!);
}

/**
 * Binds the classes, the style and the parts a class declares with `@HostAttribute`, kept by the decorator in its
 * metadata (see {@link _bindHost}): the properties of each attribute are bound as one source of it (see
 * `HostStylingRun`), merged key by key with the other sources writing it. When the context is cleared the opinions of the
 * owner on its keys are taken away, giving back the value of the sources below.
 *
 * @param owner - The web component or the custom directive.
 * @param element - Its host element.
 * @param context - The context the bindings live in.
 * @param metadata - The metadata of the class of the owner, which binds `class`, `style` or `part` at least once.
 */
export function _bindHostStyling(owner: EventHost, element: Element, context: _Context, metadata: WebComponentMetadata): void {
  const groups = getGroups(metadata)!;
  if (groups.class?.length) {
    bindStyling(owner, element, context, 'class', groups.class);
  }

  if (groups.style?.length) {
    bindStyling(owner, element, context, 'style', groups.style);
  }

  if (groups.part?.length) {
    bindStyling(owner, element, context, 'part', groups.part);
  }
}

/**
 * Adds the listeners a class declares with `@HostListener`, kept by the decorator in its metadata (see
 * {@link _bindHost}): each one is added to the element, or joins the listener the owners of the window or of the document
 * it names share (see {@link listen}), the one of a key event calling the method only for its key. They are removed when
 * the context is cleared.
 *
 * @param owner - The web component or the custom directive.
 * @param element - Its host element.
 * @param context - The context the listeners live in.
 * @param metadata - The metadata of the class of the owner, which declares one listener at least.
 */
export function _bindHostListeners(owner: EventHost, element: Element, context: _Context, metadata: WebComponentMetadata): void {
  const listeners = metadata[INTERNAL_HOST_LISTENERS]!;
  for (let i = 0; i < listeners.length; i++) {
    addCleanup(context, listen(owner, element, listeners[i]));
  }
}

/**
 * Starts a `@HostListener` of a web component or of a custom directive: on its host element, with a listener of its own,
 * or on the window or the document, through the listener every owner listening to the same event shares (see
 * `SharedHostListener`).
 *
 * @param owner - The web component or the custom directive.
 * @param element - Its host element.
 * @param binding - The listener, an entry of the metadata of the class of the owner.
 * @returns What stops the listener, disposed when the context of the owner is cleared.
 */
function listen(owner: EventHost, element: Element, binding: HostListenerBinding): HostListenerRun | SharedHostListenerRun {
  if (binding.target) {
    const shared = SharedHostListener.of(binding);
    const run = new SharedHostListenerRun(owner, binding, shared);
    shared.add(run);
    return run;
  }

  const listener = new HostListenerRun(owner, element, binding);
  element.addEventListener(binding.name, listener, binding.options);
  return listener;
}

/**
 * Writes the attributes, the classes, the style properties and the parts of the host element of a web component or of a
 * custom directive as its `@HostAttribute` declare, once and without binding them: what the server writes on the tag of
 * a component it renders. The attributes and the keys of `class`, `style` and `part` are merged with the other sources
 * of the element (see `_mergeAttributes`): the runs are registered on the element, so that the sources applied after
 * them find them.
 *
 * @param owner - The web component or the custom directive.
 * @param element - Its host element.
 */
export function _applyHostAttributes(owner: EventHost, element: Element): void {
  const metadata = (owner.constructor as unknown as Record<symbol, WebComponentMetadata | undefined>)[Symbol.for('Symbol.metadata')];
  const groups = getGroups(metadata);
  if (!groups) {
    return;
  }

  const { attributes } = groups;
  if (attributes?.length) {
    const run = createAttributeRun(owner, element, attributes);
    registerHostAttributes(run);
    for (let i = 0; i < attributes.length; i++) {
      applyHostAttribute(run, i);
    }
  }

  if (groups.class?.length) {
    applyStylingOnce(createRun(owner, element, 'class', groups.class));
  }

  if (groups.style?.length) {
    applyStylingOnce(createRun(owner, element, 'style', groups.style));
  }

  if (groups.part?.length) {
    applyStylingOnce(createRun(owner, element, 'part', groups.part));
  }
}

/**
 * Registers a run of the host attributes of `class`, of `style` or of `part` on its element and writes it once (see
 * {@link _applyHostAttributes}).
 *
 * @param run - The run.
 */
function applyStylingOnce(run: HostStylingRun): void {
  registerHostStyling(run);
  applyHostStyling(run);
}

/**
 * Gives the host attributes a class declares split by what they write, computed once per class.
 *
 * @param metadata - The metadata of the class.
 * @returns The groups, `undefined` when the class declares no host attribute.
 */
function getGroups(metadata: WebComponentMetadata | undefined): HostAttributeGroups | undefined {
  const properties = metadata?.[INTERNAL_HOST_ATTRIBUTES];
  if (!properties?.length) {
    return undefined;
  }

  let groups = groupsCache.get(properties);
  if (!groups) {
    groups = {
      attributes: filterKind(properties, 'attribute'),
      class: filterKind(properties, 'class'),
      style: filterKind(properties, 'style'),
      part: filterKind(properties, 'part')
    };
    groupsCache.set(properties, groups);
  }

  return groups;
}

/**
 * Gives the host attributes of a kind.
 *
 * @param properties - The host attributes of a class.
 * @param kind - The kind.
 * @returns The properties of the kind, `null` for none.
 */
function filterKind(properties: readonly HostAttributeBinding[], kind: HostAttributeBinding['kind']): HostAttributeBinding[] | null {
  const filtered = properties.filter(property => property.kind === kind);
  return filtered.length ? filtered : null;
}

/**
 * Binds the host attributes of `class` or of `style` of an owner as one source of the attribute, registered among the
 * sources of the element and disposed with the context, then run in an effect.
 *
 * @param owner - The web component or the custom directive.
 * @param element - Its host element.
 * @param context - The context the binding lives in.
 * @param attribute - The attribute.
 * @param bindings - The host attributes of the attribute.
 */
function bindStyling(owner: EventHost, element: Element, context: _Context, attribute: StylingAttribute, bindings: readonly HostAttributeBinding[]): void {
  const run = createRun(owner, element, attribute, bindings);
  registerHostStyling(run);
  // A cleanup before its first run, which may throw: registered, the run would outlive its owner
  addCleanup(context, run);
  _bindEffect(context, applyHostStyling, run);
}

/**
 * Creates the run of the host attributes of `class` or of `style` of an owner: of the level of the component when the
 * owner is its element, of the level of the directives otherwise, with the order of the directive.
 *
 * @param owner - The web component or the custom directive.
 * @param element - Its host element.
 * @param attribute - The attribute.
 * @param bindings - The host attributes of the attribute.
 * @returns The run.
 */
function createRun(owner: EventHost, element: Element, attribute: StylingAttribute, bindings: readonly HostAttributeBinding[]): HostStylingRun {
  return (owner as unknown) === element
    ? new HostStylingRun(owner, element, attribute, bindings, toRank(2, 0))
    : new HostStylingRun(owner, element, attribute, bindings, toRank(1, (owner as unknown as Record<symbol, number>)[DIRECTIVE_ORDER]));
}

/**
 * Binds the host attributes of the attributes of an owner, other than `class` and `style`, as one source of each
 * attribute, registered among the sources of the element and disposed with the context, then each one run in an effect
 * of its own.
 *
 * @param owner - The web component or the custom directive.
 * @param element - Its host element.
 * @param context - The context the bindings live in.
 * @param bindings - The host attributes of the attributes.
 */
function bindAttributes(owner: EventHost, element: Element, context: _Context, bindings: readonly HostAttributeBinding[]): void {
  const run = createAttributeRun(owner, element, bindings);
  registerHostAttributes(run);
  // A cleanup before the first runs, which may throw: registered, the run would outlive its owner
  addCleanup(context, run);
  for (let i = 0; i < bindings.length; i++) {
    _bindEffect(context, applyHostAttribute, run, i);
  }
}

/**
 * Creates the run of the host attributes of the attributes of an owner: of the level of the component when the owner is
 * its element, of the level of the directives otherwise, with the order of the directive.
 *
 * @param owner - The web component or the custom directive.
 * @param element - Its host element.
 * @param bindings - The host attributes of the attributes.
 * @returns The run.
 */
function createAttributeRun(owner: EventHost, element: Element, bindings: readonly HostAttributeBinding[]): HostAttributeRun {
  return (owner as unknown) === element
    ? new HostAttributeRun(owner, element, bindings, toRank(2, 0))
    : new HostAttributeRun(owner, element, bindings, toRank(1, (owner as unknown as Record<symbol, number>)[DIRECTIVE_ORDER]));
}
