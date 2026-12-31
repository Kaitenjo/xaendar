/**
 * A type parameter of the class of a component or of a directive.
 */
export type ClassTypeParameter = {
  /**
   * The name of the type parameter.
   */
  name: string;
  /**
   * Whether it has a default type (`T = string`), which a template giving it no type gets.
   */
  hasDefault: boolean;
  /**
   * `true` when it is declared `const` (`<const To extends string>`): a value bound to a property typed by it is inferred
   * as its literal, a static value included. Left out otherwise.
   */
  isConst?: true;
  /**
   * `true` when it has a constraint (`Key extends keyof Row`), often made of literals: a literal bound to a property typed
   * by it is inferred as itself too, never as the `string` that the constraint would refuse. Left out otherwise.
   */
  isConstrained?: true;
};
