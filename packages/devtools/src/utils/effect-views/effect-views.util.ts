import { membersOf } from '@xaendar/internals/dom';
import type { CoreRuntime } from '../../types/runtime.type';
import type { SourceView } from '../../types/inspected-node.type';
import { describeValue, type ListedNames } from '../describe-value/describe-value.util';

/**
 * How many computed signals reading one another are followed.
 */
const MAX_DEPTH = 5;

/**
 * How many signals of a reader are described.
 */
const MAX_SOURCES = 100;

/**
 * How many readers of a signal are named.
 */
const MAX_READERS = 100;

/**
 * How many signals are described for all the effects of an element: the rows of a list may each read a signal of every row
 * in a method, which no computed signal holds once for all.
 */
export const MAX_ELEMENT_SOURCES = 5_000;

/**
 * What the readers of an element share while their signals are described.
 */
export type SharedSources = {
  /**
   * The computed signals followed already.
   */
  readonly followed: Set<object>;
  /**
   * How many signals may still be described.
   */
  left: number;
  /**
   * The names of the members of the values described already: many readers may read one large object.
   */
  readonly names: ListedNames;
};

/**
 * No place of a value is expanded among the sources.
 */
const NONE: ReadonlySet<string> = new Set();

/**
 * Gives the name of an object of the application: the tag of an element, the class of anything else.
 *
 * @param owner - The object.
 * @returns The name.
 */
export function nameOwner(owner: object): string {
  return owner instanceof Element ? `<${membersOf(owner).localName}>` : owner.constructor.name;
}

/**
 * Describes the signals an effect or a computed signal read in its last run, following the computed ones, each once: the
 * effects of the rows of a list may all read one computed signal, which reads a signal of each row.
 *
 * @param core - The runtime of the application.
 * @param node - The node of the reader.
 * @param nameSignal - Gives the name of a signal.
 * @param shared - What the readers of the element share: this call takes its part.
 * @param depth - How many readers hold this one.
 * @returns The signals, the last one telling how many are left out.
 */
export function describeSources(core: CoreRuntime, node: Signal.Computed<unknown>, nameSignal: (node: object) => string, shared: SharedSources, depth = 0): SourceView[] {
  const sources = core.getSources(node);
  const count = Math.min(sources.length, MAX_SOURCES, shared.left);
  shared.left -= count;
  const views = sources.slice(0, count).map((source): SourceView => {
    const follow = source instanceof Signal.Computed && depth + 1 < MAX_DEPTH && !shared.followed.has(source);
    if (follow) {
      shared.followed.add(source);
    }

    return {
      name: nameSignal(source),
      value: describeValue(core, source, [], NONE, shared.names),
      sources: follow ? describeSources(core, source, nameSignal, shared, depth + 1) : []
    };
  });
  if (sources.length > count) {
    views.push({ name: '…', value: { type: 'undefined', text: `${sources.length - count} more`, expandable: false }, sources: [] });
  }

  return views;
}

/**
 * Names what reads a signal: the effects, with the component they belong to, and the computed signals.
 *
 * @param core - The runtime of the application.
 * @param value - The signal, or a value that is none.
 * @param nameSignal - Gives the name of a signal.
 * @param ownerOf - Gives the owner of an effect.
 * @returns The names, the last one telling how many readers are left out.
 */
export function describeReaders(core: CoreRuntime, value: unknown, nameSignal: (node: object) => string, ownerOf: (effect: Signal.Computed<unknown>) => string): string[] {
  const node = core.getSignalNode(value);
  if (!node) {
    return [];
  }

  const readers = Signal.subtle.introspectSinks(node).filter(sink => sink instanceof Signal.Computed);
  const names = readers.slice(0, MAX_READERS).map(sink => core.isEffect(sink) ? `${ownerOf(sink)} ${core.describeEffect(sink).label}`.trimStart() : nameSignal(core.getReader(sink)));
  if (readers.length > names.length) {
    names.push(`… ${readers.length - names.length} more`);
  }

  return names;
}
