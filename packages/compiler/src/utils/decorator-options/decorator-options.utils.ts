import { Expression, isAsExpression, isIdentifier, isMethodDeclaration, isNonNullExpression, isParenthesizedExpression, isPropertyAssignment, isSatisfiesExpression, isShorthandPropertyAssignment, isStringLiteralLike, isTypeAssertionExpression, Node, ObjectLiteralElementLike, ObjectLiteralExpression, StringLiteralLike } from 'typescript';

/**
 * Reads an expression of the options of a decorator as the runtime receives it: without the parentheses, the type
 * assertions (`as const`, `<T>x`), the `satisfies` and the non-null assertions wrapping it, which change nothing at run
 * time.
 *
 * @param expression - The expression.
 * @returns The expression they wrap.
 */
export function unwrapOption(expression: Expression): Expression {
  while (isParenthesizedExpression(expression) || isAsExpression(expression) || isSatisfiesExpression(expression) || isTypeAssertionExpression(expression) || isNonNullExpression(expression)) {
    expression = expression.expression;
  }

  return expression;
}

/**
 * Gives the name of a property of an object literal of options, written as an identifier or a string (`'alias': 'x'`).
 *
 * @param property - The property.
 * @returns Its name, `undefined` for a spread, a computed name or a number.
 */
export function getOptionName(property: ObjectLiteralElementLike): string | undefined {
  const name = property.name;
  return name && (isIdentifier(name) || isStringLiteralLike(name)) ? name.text : undefined;
}

/**
 * Finds a property of an object literal of options by its name: the last one, as the object the runtime receives
 * holds.
 *
 * @param options - The object literal.
 * @param name - The name of the property.
 * @returns The property, `undefined` when the object literal writes none.
 */
export function findOption(options: ObjectLiteralExpression, name: string): ObjectLiteralElementLike | undefined {
  for (let i = options.properties.length - 1; i >= 0; i--) {
    const property = options.properties[i];
    if (getOptionName(property) === name) {
      return property;
    }
  }

  return undefined;
}

/**
 * Gives the value a property of an object literal of options sets (see {@link unwrapOption}): the name itself for a
 * shorthand property (`{ directive }`), the method for a method (`transform(value) {…}`).
 *
 * @param property - The property, if any.
 * @returns Its value, `undefined` without the property or for an accessor.
 */
export function getOptionValue(property: ObjectLiteralElementLike | undefined): Node | undefined {
  if (!property) {
    return undefined;
  }

  if (isPropertyAssignment(property)) {
    return unwrapOption(property.initializer);
  }

  return isShorthandPropertyAssignment(property) ? property.name : isMethodDeclaration(property) ? property : undefined;
}

/**
 * Gives the string a value of the options of a decorator holds, written as a string literal or a template literal
 * without substitutions (see {@link unwrapOption}).
 *
 * @param value - The value.
 * @returns The literal, `undefined` for any other value.
 */
export function getStringOption(value: Node | undefined): StringLiteralLike | undefined {
  return value && isStringLiteralLike(value) ? value : undefined;
}

/**
 * Finds the properties of an object literal of options the compiler cannot read by name: a spread, or a computed name
 * (`[key]: …`), whose options it would leave out.
 *
 * @param options - The object literal.
 * @returns The first one, `undefined` when every property has a name.
 */
export function findUnnamedOption(options: ObjectLiteralExpression): ObjectLiteralElementLike | undefined {
  return options.properties.find(property => getOptionName(property) === undefined);
}
