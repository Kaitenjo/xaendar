import { type AsExpression, type Diagnostic, type Expression, forEachChild, isAsExpression, isBinaryExpression, isConditionalExpression, isIdentifier, isParenthesizedExpression, isPropertyAccessExpression, isSatisfiesExpression, type Node, type SatisfiesExpression, SyntaxKind, type Type, type TypeChecker } from 'typescript';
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
 * `num || 1`), nor for the one of a cast (`num as number`): they are looked for here.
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
  const hint = diagnostic.relatedInformation?.find(({ code }) => code === CALL_HINT);
  const value = findUncalledOperand(diagnostic, checker) ?? (hint?.file && findNode(hint.file, hint.start!, hint.start! + hint.length!));
  return value && describeUncalledValue(value, 'not the value expected here');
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
 * Finds the value an error is about: the one of a `satisfies` or of a cast, or an argument.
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

  const argument = code === ARGUMENT_ERROR ? findNode(file, start, start + length) as Expression | undefined : undefined;
  // None for the values a spread gives
  const expected = argument && checker.getContextualType(argument);
  return expected && { expression: argument, expected, cast: false };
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
 * Writes the message about a signal, or a function, a template reads without calling it, naming it as the template does.
 *
 * @param expression - The expression of the type-check code, between parentheses or not.
 * @param reason - What is wrong with the value left uncalled there.
 * @returns The message.
 */
export function describeUncalledValue(expression: Node, reason: 'always true' | 'not the value expected here' | 'not the value to write'): string {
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
