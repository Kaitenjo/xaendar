import type { AsExpression, CallExpression, ConditionalTypeNode, Diagnostic, Expression, IndexedAccessTypeNode, Node, NodeWithTypeArguments, PropertyAccessExpression, SatisfiesExpression, Type, TypeAliasDeclaration, TypeChecker, TypeNode, TypeQueryNode, TypeReference, TypeReferenceNode, VariableDeclaration } from 'typescript';
import { forEachChild, isAsExpression, isBinaryExpression, isCallExpression, isCaseClause, isConditionalExpression, isIdentifier, isParenthesizedExpression, isPropertyAccessExpression, isSatisfiesExpression, isTypeQueryNode, isVariableDeclaration, SyntaxKind } from 'typescript';
import { toTemplateMessage } from '../mapping-resolver/mapping-resolver.utils';

/**
 * The code of the hint TypeScript gives with a type error when the value has the expected type once called: "Did you mean
 * to call this expression?".
 */
const CALL_HINT = 6212;

/**
 * The codes of the errors about the whole value of a `satisfies` and of a cast: "Type … does not satisfy the expected
 * type …" and "Conversion of type … to type … may be a mistake…". Any other error in there is about a part of it.
 */
const VALUE_ERRORS: ReadonlySet<number> = new Set([1360, 2352]);

/**
 * The code of the error about an argument of a call, the list of a `@for` included: "Argument of type … is not assignable
 * to parameter of type …".
 */
const ARGUMENT_ERROR = 2345;

/**
 * The code of the error about a type argument: "Type … does not satisfy the constraint …".
 */
const CONSTRAINT_ERROR = 2344;

/**
 * The codes of the errors reported on a name while the value at fault is beside it, in the parent: "Type … is not
 * assignable to type …", on the variable or the member written, "Property … does not exist on type …", on the property, and
 * "The 'this' context of type … is not assignable…", on the object whose method is called.
 */
const NAME_ERRORS: ReadonlySet<number> = new Set([2322, 2339, 2684]);

/**
 * What `length` and `name` of a signal return in the types of `@xaendar/reactivity` (`Uncalled`), which tells them from
 * the ones of any other value.
 */
const UNCALLED_PROPERTY = 'call the signal to read its value';

/**
 * How the type-check code writes a type argument inferred from the values bound to the inputs: `unknown[] extends
 * __Probed[0][] ? any : __Probed[0]`.
 */
const INFERRED_TYPE = 'unknown[] extends __Probed';

/**
 * The operators whose value is the one of an operand.
 */
const CHOICE_OPERATORS: ReadonlySet<SyntaxKind> = new Set([SyntaxKind.BarBarToken, SyntaxKind.QuestionQuestionToken, SyntaxKind.AmpersandAmpersandToken]);

/**
 * What tells where an error is, and which one.
 */
type ErrorLocation = Pick<Diagnostic, 'code' | 'file' | 'start' | 'length'>;

/**
 * A value TypeScript finds of the wrong type.
 */
type CheckedValue = {
  readonly expression: Expression;
  /**
   * The type it should have.
   */
  readonly expected: Type;
  /**
   * Whether a cast takes it, which a wider type fits as well.
   */
  readonly cast: boolean;
};

/**
 * Describes the type error TypeScript reports on the type-check code of a template for a signal, or a function, given
 * without its call where its value would fit: an input (`count="{ num }"`), a style property, the list of a `@for`, an
 * argument of a call. The error alone names the types of the signals, not what to write.
 *
 * TypeScript hints at the call only for a whole value, not for the ones an expression chooses between (`on() ? num : 0`,
 * `num || 1`), nor for the one of a cast (`num as number`): they are looked for here. So are `length` and `name` of a
 * signal (`items.length > 0`), which are the ones of a function.
 *
 * Shared by the editor and the build, so that both tell the same.
 *
 * @example
 * // <my-child count="{ num }" />
 * describeUncalledSignal(diagnostic, program.getTypeChecker()); // "'num' is a signal or a function, not the value expected here: call it to …"
 *
 * @param diagnostic - The error.
 * @param checker - The type checker of the program the error is of.
 * @returns The message, `undefined` when calling the value would not solve the error.
 */
export function describeUncalledSignal(diagnostic: ErrorLocation & Pick<Diagnostic, 'relatedInformation'>, checker: TypeChecker): string | undefined {
  const property = findUncalledProperty(diagnostic, checker);
  if (property) {
    return describeUncalledProperty(property);
  }

  const hint = diagnostic.relatedInformation?.find(({ code }) => code === CALL_HINT);
  const value = findUncalledOperand(diagnostic, checker) ?? (hint?.file && findNode(hint.file, hint.start!, hint.start! + hint.length!));
  return value && describeUncalledValue(value, 'not the value expected here', checker);
}

/**
 * Describes the type error TypeScript reports on the type-check code of a template for the value of a signal, or of a
 * function, where the signal itself is expected: a resource of an `@await`, an input taking a signal or an object that
 * reads as one. The error alone names the types, not what to write.
 *
 * Shared by the editor and the build, so that both tell the same.
 *
 * @example
 * // @await (user()) { … }
 * describeCalledSignal(diagnostic, program.getTypeChecker()); // "'user()' is a value, not the signal or the function expected here: …"
 *
 * @param diagnostic - The error.
 * @param checker - The type checker of the program the error is of.
 * @returns The message, `undefined` when leaving out the call would not solve the error.
 */
export function describeCalledSignal(diagnostic: ErrorLocation, checker: TypeChecker): string | undefined {
  const checked = findCheckedValue(diagnostic, checker);
  const call = checked && getOperands(checked.expression).find((operand): operand is CallExpression => isCallExpression(operand)
    && !operand.arguments.length
    && !checker.isTypeAssignableTo(checker.getTypeAtLocation(operand), checked.expected)
    && checker.isTypeAssignableTo(checker.getTypeAtLocation(operand.expression), checked.expected));
  if (!call) {
    return undefined;
  }

  const name = toTemplateMessage(call.expression.getText());
  return `'${name}()' is a value, not the signal or the function expected here: give it without calling it, ${name}.`;
}

/**
 * Moves onto the value bound to an input the error TypeScript reports on the type argument inferred from it, when it does
 * not satisfy the constraint of the type parameter: on the line of the type-check code instantiating the generic
 * component or directive, mapped onto its name.
 *
 * Shared by the editor and the build, so that both underline the same.
 *
 * @example
 * // <a @@routerLink(to="{ rows() }")>, whose `to` is a string: the error is on `rows()`, not on `routerLink`
 *
 * @param diagnostic - The error.
 * @param checker - The type checker of the program the error is of.
 * @returns The error on the value, or as it is: another error, or the one of a type inferred from several values, from
 *   the branches of a conditional binding, or written in the template.
 */
export function locateConstraintError<Error extends ErrorLocation>(diagnostic: Error, checker: TypeChecker): Error {
  const value = diagnostic.code === CONSTRAINT_ERROR ? findCheckedValue(diagnostic, checker)?.expression : undefined;
  return value ? { ...diagnostic, start: value.getStart(), length: value.getWidth() } : diagnostic;
}

/**
 * Finds the signal, or the function, a value of the wrong type takes without calling it.
 *
 * @param diagnostic - The error.
 * @param checker - The type checker of the program the error is of.
 * @returns Its expression, `undefined` when the error is another one, or calling none would give the type expected.
 */
function findUncalledOperand(diagnostic: ErrorLocation, checker: TypeChecker): Expression | undefined {
  const checked = findCheckedValue(diagnostic, checker);
  if (!checked) {
    return undefined;
  }

  const { expression, expected, cast } = checked;
  return getOperands(expression).find(operand => {
    const type = checker.getTypeAtLocation(operand);
    return !checker.isTypeAssignableTo(type, expected) && type.getCallSignatures().some(signature => {
      const value = signature.getReturnType();
      return !signature.parameters.length && (checker.isTypeAssignableTo(value, expected) || cast && checker.isTypeAssignableTo(expected, value));
    });
  });
}

/**
 * Finds the value an error is about: the one of a `satisfies` or of a cast, an argument, or the one a type argument is
 * inferred from.
 *
 * @param diagnostic - The error.
 * @param checker - The type checker of the program the error is of.
 * @returns The value, `undefined` when the error is about anything else.
 */
function findCheckedValue({ code, file, start = 0, length = 0 }: ErrorLocation, checker: TypeChecker): CheckedValue | undefined {
  if (!file) {
    return undefined;
  }

  if (VALUE_ERRORS.has(code)) {
    const typed = findTypedExpression(file, start);
    return typed && { expression: typed.expression, expected: checker.getTypeFromTypeNode(typed.type), cast: isAsExpression(typed) };
  }

  if (code === CONSTRAINT_ERROR) {
    const typeArgument = findNode(file, start, start + length) as TypeNode | undefined;
    return typeArgument && findInferringValue(typeArgument, checker);
  }

  const argument = code === ARGUMENT_ERROR ? findNode(file, start, start + length) as Expression | undefined : undefined;
  // None for the values a spread gives
  const expected = argument && checker.getContextualType(argument);
  return expected && { expression: argument, expected, cast: false };
}

/**
 * Finds the value a type argument is inferred from: {@link INFERRED_TYPE} is the one of the call to `__probe`, whose arguments are the values bound to the inputs (see `inferTypeParameters` of the type-check of the elements).
 *
 * @param typeArgument - The type argument.
 * @param checker - The type checker of its program.
 * @returns The value and the constraint, `undefined` for a type written in the template, and when several values may give
 *   the type or a conditional binding does.
 */
function findInferringValue(typeArgument: TypeNode, checker: TypeChecker): CheckedValue | undefined {
  if (!typeArgument.getText().startsWith(INFERRED_TYPE)) {
    return undefined;
  }

  // type __Probed = typeof __probed, whose value is the call
  const { objectType } = (typeArgument as ConditionalTypeNode).falseType as IndexedAccessTypeNode;
  const { type: result } = checker.getSymbolAtLocation((objectType as TypeReferenceNode).typeName)!.declarations![0] as TypeAliasDeclaration;
  const { initializer } = checker.getSymbolAtLocation((result as TypeQueryNode).exprName)!.valueDeclaration as VariableDeclaration;
  const given = (initializer as CallExpression).arguments;

  const type = checker.getTypeFromTypeNode(typeArgument);
  const matching = given.filter(value => checker.isTypeAssignableTo(checker.getTypeAtLocation(value), type));
  const values = matching.length ? matching : given;
  // The branches of a conditional binding are a function called at once
  if (values.length !== 1 || isCallExpression(values[0])) {
    return undefined;
  }

  const owner = typeArgument.parent as NodeWithTypeArguments;
  const { target } = checker.getTypeFromTypeNode(owner) as TypeReference;
  const expected = target.typeParameters![owner.typeArguments!.indexOf(typeArgument)].getConstraint()!;
  return { expression: values[0], expected, cast: false };
}

/**
 * Finds the innermost `satisfies` or cast holding a position: TypeScript reports the error of the first on its keyword.
 *
 * @param node - The node to look into.
 * @param position - The position.
 * @returns The expression, `undefined` when none holds it.
 */
function findTypedExpression(node: Node, position: number): AsExpression | SatisfiesExpression | undefined {
  if (position < node.pos || position >= node.end) {
    return undefined;
  }

  return forEachChild(node, child => findTypedExpression(child, position)) ?? (isAsExpression(node) || isSatisfiesExpression(node) ? node : undefined);
}

/**
 * Gives the expressions the value of an expression may be the one of.
 *
 * @param expression - The expression.
 * @returns The operands of the conditions and of `||`, `??` and `&&`, or the expression alone.
 */
function getOperands(expression: Expression): Expression[] {
  if (isParenthesizedExpression(expression)) {
    return getOperands(expression.expression);
  }

  if (isConditionalExpression(expression)) {
    return [...getOperands(expression.whenTrue), ...getOperands(expression.whenFalse)];
  }

  return isBinaryExpression(expression) && CHOICE_OPERATORS.has(expression.operatorToken.kind)
    ? [...getOperands(expression.left), ...getOperands(expression.right)]
    : [expression];
}

/**
 * Finds the `length` or the `name` of a signal an error is about.
 *
 * @param diagnostic - The error.
 * @param checker - The type checker of the program the error is of.
 * @returns The expression reading it, `undefined` when the error is about anything else.
 */
function findUncalledProperty(diagnostic: ErrorLocation, checker: TypeChecker): PropertyAccessExpression | undefined {
  const { code, file, start = 0, length = 0 } = diagnostic;
  const node = findCheckedValue(diagnostic, checker)?.expression ?? (file && findNode(file, start, start + length));
  if (!node) {
    return undefined;
  }

  const { parent } = node;
  return findPropertyOfSignal(NAME_ERRORS.has(code) ? parent : node, checker)
    // The value of a `switch` of another type is an error on each `case`
    ?? (parent && isCaseClause(parent) ? findPropertyOfSignal(parent.parent.parent.expression, checker) : undefined);
}

/**
 * Finds the first `length` or `name` of a signal an expression reads, or the one a `@let` it reads holds.
 *
 * @param node - The expression.
 * @param checker - The type checker of its program.
 * @returns The expression reading it, `undefined` when there is none.
 */
function findPropertyOfSignal(node: Node, checker: TypeChecker): PropertyAccessExpression | undefined {
  if (isPropertyAccessExpression(node) && isUncalledProperty(node, checker)) {
    return node;
  }

  if (isIdentifier(node) && isUncalledProperty(node, checker)) {
    const declaration = checker.getSymbolAtLocation(node)?.valueDeclaration;
    if (!declaration || !isVariableDeclaration(declaration)) {
      return undefined;
    }

    // A `@let` is a variable typed as the constant holding its value (see `getLetValue`)
    const { initializer, type } = declaration;
    const value = initializer ?? (type && isTypeQueryNode(type) ? type.exprName : undefined);
    return value && findPropertyOfSignal(value, checker);
  }

  return forEachChild(node, child => findPropertyOfSignal(child, checker));
}

/**
 * Tells whether the value of an expression is the `length` or the `name` of a signal.
 *
 * @param node - The expression.
 * @param checker - The type checker of its program.
 * @returns `true` when its type is the one the signals give them.
 */
export function isUncalledProperty(node: Expression, checker: TypeChecker): boolean {
  return checker.getNonNullableType(checker.getTypeAtLocation(node)).getCallSignatures().some(signature => {
    const returned = signature.getReturnType();
    return returned.isStringLiteral() && returned.value === UNCALLED_PROPERTY;
  });
}

/**
 * Writes the message about the `length` or the `name` of a signal, naming the signal as the template does.
 *
 * @param access - The expression reading it.
 * @returns The message.
 */
function describeUncalledProperty({ expression, questionDotToken, name }: PropertyAccessExpression): string {
  const signal = isParenthesizedExpression(expression) ? undefined : toTemplateMessage(expression.getText());
  const call = signal ? `, ${signal}${questionDotToken ? '?.' : ''}().${name.text}` : '';
  return `${signal ? `'${signal}'` : 'This expression'} is a signal, whose ${name.text} is the one of a function: call it to read its value${call}.`;
}

/**
 * Writes the message about a signal, or a function, a template reads without calling it, naming it as the template does;
 * about the signal, when the value is its `length` or its `name`.
 *
 * @param expression - The expression of the type-check code, between parentheses or not.
 * @param reason - What is wrong with the value left uncalled there.
 * @param checker - The type checker of its program.
 * @returns The message.
 */
export function describeUncalledValue(expression: Node, reason: 'always true' | 'not the value expected here' | 'not the value to write', checker: TypeChecker): string {
  const property = findPropertyOfSignal(expression, checker);
  if (property) {
    return describeUncalledProperty(property);
  }

  let value = expression;
  while (isParenthesizedExpression(value)) {
    value = value.expression;
  }

  const name = isIdentifier(value) || isPropertyAccessExpression(value) ? toTemplateMessage(value.getText()) : undefined;
  return `${name ? `'${name}'` : 'This expression'} is a signal or a function, ${reason}: call it to read its value${name ? `, ${name}()` : ''}.`;
}

/**
 * Finds the outermost node covering exactly a range of a file.
 *
 * @param node - The node to look into.
 * @param start - The start of the range.
 * @param end - The end of the range.
 * @returns The node, `undefined` when none covers it.
 */
function findNode(node: Node, start: number, end: number): Node | undefined {
  if (start < node.pos || end > node.end) {
    return undefined;
  }

  return node.getStart() === start && node.end === end ? node : forEachChild(node, child => findNode(child, start, end));
}
