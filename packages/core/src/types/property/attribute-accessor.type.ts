import type { InputSignal } from '../../signals/types/input-signal.type';

/**
 * The type of the accessor `@Attribute` accepts: the input itself when the value the conversion gives is one the input
 * takes, else an input taking that value, which the accessor is not, so the decorator does not compile.
 *
 * @template Value - The type of the accessor.
 * @template Incoming - The type of the value the conversion of `@Attribute` gives, `never` without a function.
 */
export type AttributeAccessor<Value, Incoming> = Value extends InputSignal<unknown, infer In> ? [Incoming] extends [In] ? Value : InputSignal<unknown, Incoming> : never;
