import { describeDoubleBraces, describeUncalledValue, isUncalledProperty, type RenderedValue, toTemplateMessage, type TypeCheckResult } from '@xaendar/compiler';
import { type Diagnostic, DiagnosticCategory, type Expression, forEachChild, isBinaryExpression, isCallExpression, isExpressionStatement, isObjectLiteralExpression, isParenthesizedExpression, isPrefixUnaryExpression, isPropertyAssignment, isShorthandPropertyAssignment, isTemplateExpression, type LanguageService, type Node, type SourceFile, SyntaxKind, type Type, type TypeChecker, TypeFlags } from 'typescript';

/**
 * The code of the diagnostic reporting a signal, or a function, a template writes without calling it.
 */
export const UNCALLED_VALUE_CODE = 90002;

/**
 * The code of the diagnostic reporting the listener of an event that only reads a signal.
 */
export const IDLE_LISTENER_CODE = 90003;

/**
 * The code of the diagnostic reporting an object, or a list, a template writes as a string.
 */
export const WRITTEN_OBJECT_CODE = 90004;

/**
 * How a template uses a value it writes as a string.
 */
type WrittenRole = Exclude<RenderedValue['role'], 'condition' | 'listener'>;

/**
 * What to do with an object instead of writing it, by how the template uses it.
 */
const OBJECT_HINTS: Record<WrittenRole, string> = {
  text: 'write one of its values, or JSON.stringify(…)',
  class: 'toggle each class with class.name="{ … }", or give it to @@class',
  style: 'set each property with style.name="{ … }", or give an object to @@style',
  part: 'toggle each part with part.name="{ … }"'
};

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
 * reading a signal (`(click)="open()"`) does nothing, which is a warning. An object the template writes as a string
 * (`{{ name }}`, `class="{ ({ active: on() }) }"`) is found with them.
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
 * @param written - How the template uses the strings the node holds: the ones of a `class` are read as its value.
 */
function visit(node: Node, search: BindingSearch, written: WrittenRole = 'text'): void {
  let stringRole = written;
  if (isExpressionStatement(node)) {
    const role = findRole(node, search);
    if (role === 'listener') {
      checkListener(node.expression, search);
    } else if (role) {
      check(node.expression, role, search);
      stringRole = role === 'condition' ? written : role;
    }
  } else if (isTemplateExpression(node)) {
    for (let i = 0; i < node.templateSpans.length; i++) {
      check(node.templateSpans[i].expression, written, search);
    }
  } else if (isPrefixUnaryExpression(node) && node.operator === SyntaxKind.ExclamationToken) {
    check(node.operand, 'condition', search);
  } else if (isBinaryExpression(node) && node.operatorToken.kind === SyntaxKind.PlusToken && search.checker.getTypeAtLocation(node).flags & TypeFlags.StringLike) {
    // Any other sum of a function is an error of TypeScript already
    check(node.left, written, search);
    check(node.right, written, search);
  }

  forEachChild(node, child => visit(child, search, stringRole));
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
 * Reports an expression whose value is a signal or a function, or an object where the template writes a string.
 *
 * @param expression - The expression.
 * @param role - How the template uses the value: a function that may be missing says something in a `condition`.
 * @param search - The search, whose diagnostics are filled.
 */
function check(expression: Expression, role: WrittenRole | 'condition', { file, checker, diagnostics }: BindingSearch): void {
  let value = expression;
  while (isParenthesizedExpression(value)) {
    value = value.expression;
  }

  const types = getConstituents(checker.getTypeAtLocation(value));
  // The `length` of a signal that may be missing (`maybe?.length`) never tells whether there is one
  const uncalled = role === 'condition' ? types.every(isCallable) || isUncalledProperty(value, checker) : types.some(isCallable);
  const messageText = uncalled ? describeUncalledValue(value, role === 'condition' ? 'always true' : 'not the value to write', checker)
    : role === 'condition' ? undefined
    : describeWrittenObject(value, types, role, checker);
  if (messageText) {
    diagnostics.push({
      file,
      start: value.getStart(file),
      length: value.getWidth(file),
      category: DiagnosticCategory.Error,
      code: uncalled ? UNCALLED_VALUE_CODE : WRITTEN_OBJECT_CODE,
      messageText
    });
  }
}

/**
 * Describes the object, or the list, a template writes as a string. A text, or an attribute of any name, takes the value of
 * any type, which may be meant (a list, `1,2`): only an object literal written there is a mistake, the interpolation with
 * two braces of other frameworks (`{{ name }}`) above all. The `class`, the `style` and the `part` of an element are read
 * from their type.
 *
 * @param value - The expression.
 * @param types - The types its value may have.
 * @param role - How the template uses the value.
 * @param checker - The type checker of the shim.
 * @returns The message, `undefined` for a value the template can write.
 */
function describeWrittenObject(value: Expression, types: readonly Type[], role: WrittenRole, checker: TypeChecker): string | undefined {
  if (isObjectLiteralExpression(value) && value.properties.length === 1) {
    const [property] = value.properties;
    // `{ name }`, which the shim writes as `{ name: root.name }`, or as it is for a variable of the template
    const read = isShorthandPropertyAssignment(property) ? property.name : isPropertyAssignment(property) ? property.initializer : undefined;
    const name = property.name?.getText();
    if (read && name && toTemplateMessage(read.getText()) === name) {
      return describeDoubleBraces(name, getConstituents(checker.getTypeAtLocation(read)).some(isCallable) ? `${name}()` : name);
    }
  }

  const list = types.some(type => checker.isArrayType(type) || checker.isTupleType(type));
  if (role === 'text' ? isObjectLiteralExpression(value) : list || types.some(type => isPlainObject(type, checker))) {
    return `${list ? 'A list is written with commas between its items' : 'An object is written as [object Object]'}: ${OBJECT_HINTS[role]}.`;
  }

  return undefined;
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
 * Tells whether the values of a type are objects with no string of their own: the type declares some member, or the type of
 * any (`Record<string, boolean>`), as `{}` holds a string too, and no `toString` of its own, as the one of a `DOMTokenList`
 * or of a `URL`.
 *
 * @param type - The type.
 * @param checker - The type checker of the shim.
 * @returns `true` for an object written as `[object Object]`.
 */
function isPlainObject(type: Type, checker: TypeChecker): boolean {
  // An intersection with another type (`string & { brand: … }`) is a value of that type
  if (!(type.isIntersection() ? type.types : [type]).every(({ flags }) => flags & TypeFlags.Object)) {
    return false;
  }

  // Not `getProperty`, which finds the members of any object too
  const properties = type.getProperties();
  return (properties.length > 0 || checker.getIndexInfosOfType(type).length > 0) && !properties.some(({ name }) => name === 'toString');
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
