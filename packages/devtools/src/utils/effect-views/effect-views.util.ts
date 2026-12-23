import type { CoreRuntime } from '../../types/runtime.type';
import type { SourceView } from '../../types/inspected-node.type';
import { describeValue } from '../describe-value/describe-value.util';

/**
 * How many computed signals reading one another are followed.
 */
const MAX_DEPTH = 5;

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
  return owner instanceof Element ? `<${owner.localName}>` : owner.constructor.name;
}

/**
 * Describes the signals an effect or a computed signal read in its last run, following the computed ones.
 *
 * @param core - The runtime of the application.
 * @param node - The node of the reader.
 * @param nameSignal - Gives the name of a signal.
 * @param depth - How many readers hold this one.
 * @returns The signals.
 */
export function describeSources(core: CoreRuntime, node: Signal.Computed<unknown>, nameSignal: (node: object) => string, depth = 0): SourceView[] {
  return depth === MAX_DEPTH ? [] : Signal.subtle.introspectSources(node).map(source => ({
    name: nameSignal(source),
    value: describeValue(core, source, [], NONE),
    sources: source instanceof Signal.Computed ? describeSources(core, source, nameSignal, depth + 1) : []
  }));
}

/**
 * Names what reads a signal: the effects, with the component they belong to, and the computed signals.
 *
 * @param core - The runtime of the application.
 * @param value - The signal, or a value that is none.
 * @param nameSignal - Gives the name of a signal.
 * @param ownerOf - Gives the owner of an effect.
 * @returns The names.
 */
export function describeReaders(core: CoreRuntime, value: unknown, nameSignal: (node: object) => string, ownerOf: (effect: Signal.Computed<unknown>) => string): string[] {
  const node = core.getSignalNode(value);
  return node ? Signal.subtle.introspectSinks(node)
    .filter(sink => sink instanceof Signal.Computed)
    .map(sink => core.isEffect(sink) ? `${ownerOf(sink)} ${core.describeEffect(sink).label}`.trimStart() : nameSignal(sink)) : [];
}
