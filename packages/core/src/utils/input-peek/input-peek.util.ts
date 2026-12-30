import type { InputSignal } from '../../signals/types/input-signal.type';

/**
 * The element or the directive whose input is being peeked at (see {@link _peekInput}), and the name of its property.
 */
let peekedOwner: object | undefined;
let peekedProperty: string | undefined;

/**
 * The default the accessor of the input peeked at gave, having no signal yet.
 */
let peekedDefault: unknown;

/**
 * Reads an input without creating its signal: the default of an input nobody bound nor read, else its value, as calling
 * the input gives.
 *
 * N.B. Deliberate, to save memory: a directive applied to each row of a list, whose inputs are read once as it starts,
 * would otherwise keep a signal for each one the template leaves out. An input an effect or a template follows is read
 * by calling it: peeked at while it has no signal, nothing tells the effect of its first value.
 *
 * @param owner - The element or the directive.
 * @param property - The name of the property of the input.
 * @returns The value.
 */
export function _peekInput<Property extends string, Owner extends Readonly<Record<Property, InputSignal<unknown, unknown>>>>(owner: Owner, property: Property): ReturnType<Owner[Property]> {
  peekedOwner = owner;
  peekedProperty = property;
  const input = owner[property] as Owner[Property] | undefined;
  const value = input ? input() : peekedDefault;
  peekedOwner = peekedDefault = undefined;
  return value as ReturnType<Owner[Property]>;
}

/**
 * Gives {@link _peekInput} the default of an input whose accessor has no signal yet, when it is the one peeked at.
 *
 * @param owner - The element or the directive whose accessor is read.
 * @param property - The name of the property of the input.
 * @param defaultValue - The default of the input.
 * @returns `true` when the input is peeked at, which creates no signal.
 */
export function takesPeek(owner: object, property: string, defaultValue: unknown): boolean {
  if (owner !== peekedOwner || property !== peekedProperty) {
    return false;
  }

  peekedDefault = defaultValue;
  return true;
}
