/**
 * Reads a value of the router, as a signal is read: the effects and the bindings reading it run again when it changes.
 *
 * @template Value - The type of the value.
 */
export type Getter<Value> = () => Value;
