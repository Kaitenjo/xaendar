/**
 * An effect, as the devtools show it.
 */
export type InspectedEffect = {
  /**
   * Whether it is a binding of a template (`'binding'`), a `@HostAttribute` (`'host'`), an `effect()` (`'effect'`) or a
   * `resource()` (`'resource'`).
   */
  readonly kind: 'binding' | 'host' | 'effect' | 'resource';
  /**
   * What it updates or runs: `text`, the name of the attribute or of the input, the block (`@if`), or the first line of
   * the callback of an `effect()`.
   */
  readonly label: string;
  /**
   * The component or the directive it belongs to, `undefined` when nothing tells: the `effect()` of a component is found
   * by `getEffects()` of its owner.
   */
  readonly owner: object | undefined;
  /**
   * The node it updates, `undefined` when it updates none.
   */
  readonly node: Node | undefined;
};
