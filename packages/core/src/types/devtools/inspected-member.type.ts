import type { SignalKind } from './signal-kind.type';

/**
 * A member of a component or of a directive, as the devtools show it.
 */
export type InspectedMember = {
  /**
   * The name of the member.
   */
  readonly name: string;
  /**
   * What the member is: a signal, by what created it, an event (`@Event`), or a field holding anything else.
   */
  readonly kind: SignalKind | 'event' | 'field';
  /**
   * The name the templates use, when it is another one.
   */
  readonly alias?: string;
  /**
   * The value of the member: the signal itself, never what it holds. `undefined` for an event.
   */
  readonly value: unknown;
};
