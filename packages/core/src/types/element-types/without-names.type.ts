/**
 * The native events, or their listeners, without the names a component declares as events of its own: an output named like
 * a native event (`input`) has its own type, not the intersection of both.
 *
 * N.B. Deliberate, for speed: `Native` itself when no name is in common, as for most components, instead of a copy of it
 * for each class. Do not reduce it to the `Omit`.
 *
 * @template Native - The native events, or their listeners, by name.
 * @template Names - The names the component declares.
 */
export type WithoutNames<Native, Names extends PropertyKey> = [Extract<keyof Native, Names>] extends [never] ? Native : Omit<Native, Names>;
