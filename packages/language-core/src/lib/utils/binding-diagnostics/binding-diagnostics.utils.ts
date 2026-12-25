import { type RenderedValue, toTemplateMessage, type TypeCheckResult } from '@xaendar/compiler';
import { type Diagnostic, DiagnosticCategory, type Expression, forEachChild, isBinaryExpression, isCallExpression, isExpressionStatement, isIdentifier, isParenthesizedExpression, isPrefixUnaryExpression, isPropertyAccessExpression, isTemplateExpression, type LanguageService, type Node, type SourceFile, SyntaxKind, type Type, type TypeChecker, TypeFlags } from 'typescript';

/**
 * The code of the diagnostic reporting a signal, or a function, a template writes without calling it.
 */
export const UNCALLED_VALUE_CODE = 90002;

/**
 * The code of the diagnostic reporting the listener of an event that only reads a signal.
 */
export const IDLE_LISTENER_CODE = 90003;

/**
 * What the search of the problems of the bindings reads, and the diagnostics it fills.
 */
type BindingSearch = {
  /**
   * The shim.
   */
  readonly file: SourceFile;
  /**
   * The type checker of the shim.
   */
  readonly checker: TypeChecker;
  /**
   * The line of the shim the type-check code starts at.
   */
  readonly bodyLineOffset: number;
  /**
   * The mapping table of the type-check code.
   */
  readonly table: TypeCheckResult['mappingTable'];
  /**
   * How the template uses the values TypeScript accepts whatever they are, by the offset they start at.
   */
  readonly roles: ReadonlyMap<number, RenderedValue['role']>;
  /**
   * The diagnostics, filled.
   */
  readonly diagnostics: Diagnostic[];
};

/**
 * Finds the signals and the functions a template writes without calling them, which TypeScript accepts as any other
 * value: in a text or an attribute (`{ label }`, written as the code of the function), in a string (`{ `Hi ${name}` }`),
 * and in a condition it does not check, always true (`class.on="{ active }"`, `!loading`). The listener of an event only
 * reading a signal (`(click)="open()"`) does nothing, which is a warning.
 *
 * The problems are TypeScript diagnostics of the shim, on the expression: they are reported like the other diagnostics of
 * the shim.
 *
 * @param languageService - The language service the shim belongs to.
 * @param shimPath - The path of the shim.
 * @param bodyLineOffset - The line of the shim the type-check code starts at.
 * @param typeCheck - The type-check code of the template, with the expressions whose values TypeScript accepts whatever they are.
 * @returns The diagnostics, `undefined` if there is none.
 */
export function getBindingDiagnostics(languageService: LanguageService, shimPath: string, bodyLineOffset: number, typeCheck: Pick<TypeCheckResult, 'mappingTable' | 'renderedValues'>): Diagnostic[] | undefined {
  const program = languageService.getProgram()!;
  const diagnostics = new Array<Diagnostic>();
  const file = program.getSourceFile(shimPath)!;
  visit(file, {
    file,
    checker: program.getTypeChecker(),
    bodyLineOffset,
    table: typeCheck.mappingTable,
    roles: new Map(typeCheck.renderedValues?.map(({ start, role }) => [start, role])),
    diagnostics
  });
  return diagnostics.length ? diagnostics : undefined;
}

/**
 * Checks the values a node of the shim writes, and the ones of the nodes it holds.
 *
 * @param node - The node.
 * @param search - The search.
 */
function visit(node: Node, search: BindingSearch): void {
  if (isExpressionStatement(node)) {
    const role = findRole(node, search);
    if (role === 'listener') {
      checkListener(node.expression, search);
    } else if (role) {
      check(node.expression, role === 'condition', search);
    }
  } else if (isTemplateExpression(node)) {
    for (let i = 0; i < node.templateSpans.length; i++) {
      check(node.templateSpans[i].expression, false, search);
    }
  } else if (isPrefixUnaryExpression(node) && node.operator === SyntaxKind.ExclamationToken) {
    check(node.operand, true, search);
  } else if (isBinaryExpression(node) && node.operatorToken.kind === SyntaxKind.PlusToken && search.checker.getTypeAtLocation(node).flags & TypeFlags.StringLike) {
    // Any other sum of a function is an error of TypeScript already
    check(node.left, false, search);
    check(node.right, false, search);
  }

  forEachChild(node, child => visit(child, search));
}

/**
 * Tells how the template uses the value of a statement of the shim.
 *
 * @param statement - The statement.
 * @param search - The search.
 * @returns The role of the value, `undefined` when TypeScript checks it.
 */
function findRole(statement: Node, { file, bodyLineOffset, table, roles }: BindingSearch): RenderedValue['role'] | undefined {
  const { line, character } = file.getLineAndCharacterOfPosition(statement.getStart(file));
  // The first mapping is the one of the whole expression, the ones of its parts follow it
  const mapping = table.get(line - bodyLineOffset)?.find(({ columnStart }) => columnStart === character);
  return mapping && roles.get(mapping.original.start);
}

/**
 * Reports an expression whose value is a signal or a function.
 *
 * @param expression - The expression.
 * @param condition - Whether only the truth of the value matters: a function that may be missing says something then.
 * @param search - The search, whose diagnostics are filled.
 */
function check(expression: Expression, condition: boolean, { file, checker, diagnostics }: BindingSearch): void {
  let value = expression;
  while (isParenthesizedExpression(value)) {
    value = value.expression;
  }

  const types = getConstituents(checker.getTypeAtLocation(value));
  if (condition ? types.every(isCallable) : types.some(isCallable)) {
    const text = toTemplateMessage(value.getText(file));
    const named = isIdentifier(value) || isPropertyAccessExpression(value);
    diagnostics.push({
      file,
      start: value.getStart(file),
      length: value.getWidth(file),
      category: DiagnosticCategory.Error,
      code: UNCALLED_VALUE_CODE,
      messageText: `${named ? `'${text}'` : 'This expression'} is a signal or a function, ${condition ? 'always true' : 'not the value to write'}: call it to read its value${named ? `, ${text}()` : ''}.`
    });
  }
}

/**
 * Warns about the listener of an event whose call only reads a signal.
 *
 * @param expression - The expression of the statement: the call, or the check of the name of the event, mapped alike.
 * @param search - The search, whose diagnostics are filled.
 */
function checkListener(expression: Expression, { file, checker, diagnostics }: BindingSearch): void {
  if (!isCallExpression(expression)) {
    return;
  }

  const { expression: callee } = expression;
  // A signal is the function giving its value which has the `get` of the TC39 signals too
  if (getConstituents(checker.getTypeAtLocation(callee)).every(type => isCallable(type) && type.getProperty('get'))) {
    const text = toTemplateMessage(callee.getText(file));
    diagnostics.push({
      file,
      start: callee.getStart(file),
      length: callee.getWidth(file),
      category: DiagnosticCategory.Warning,
      code: IDLE_LISTENER_CODE,
      messageText: `This listener does nothing: ${text}() only reads the signal. Write it, as in ${text}.set(…), or call a method of the component.`
    });
  }
}

/**
 * Gives the types a value may have.
 *
 * @param type - The type of the value.
 * @returns The constituents of a union, the type itself otherwise.
 */
function getConstituents(type: Type): readonly Type[] {
  return type.isUnion() ? type.types : [type];
}

/**
 * Tells whether the values of a type can be called.
 *
 * @param type - The type.
 * @returns `true` for a function, a signal included.
 */
function isCallable(type: Type): boolean {
  return type.getCallSignatures().length > 0;
}
