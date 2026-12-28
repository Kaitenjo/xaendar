/**
 * The type of an event of a target, read from its `on…` property (`onresize` of a window, `onmessage` of a socket):
 * `Event` when it has none.
 *
 * @template Target - The type of the target.
 * @template Type - The name of the event.
 */
export type EventOf<Target, Type extends string> = Type extends string
  ? `on${Type}` extends keyof Target
    ? NonNullable<Target[`on${Type}`]> extends (event: infer Dispatched) => unknown ? Dispatched : Event
    : Event
  : never;
