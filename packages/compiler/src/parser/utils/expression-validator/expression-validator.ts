import { slice } from '@xaendar/common';
import { type BinaryExpression, type Diagnostic, type Expression, LanguageVariant, Node, type ObjectLiteralElementLike, type ObjectLiteralExpression, type PostfixUnaryExpression, type PrefixUnaryExpression, type PropertyAssignment, ScriptTarget, type ShorthandPropertyAssignment, SourceFile, SyntaxKind, type TaggedTemplateExpression, type TemplateLiteral, VariableStatement, createScanner, createSourceFile, factory, flattenDiagnosticMessageText, forEachChild, identifierToKeywordKind, isAsExpression, isBinaryExpression, isCallExpression, isIdentifier, isNoSubstitutionTemplateLiteral, isNonNullExpression, isOptionalChain, isStringLiteral } from 'typescript';
import type { Span } from '../../../types/span.type';
import { forEachExpressionChild } from '../../../utils/expression-children/expression-children.utils';
import { ExpressionValidationResult } from '../../types/expression-validation-result.type';
import type { HandlerHead } from '../../types/handler-head.type';

/**
 * Text the expression is prefixed with to be parsed as the initializer of a declaration.
 */
const EXPRESSION_PREFIX = 'const x = ';

/**
 * Text the handler of an event headed by a reserved word is prefixed with to be validated: read after a receiver, as
 * the name of a member, which a reserved word can be (see {@link parseReservedHandler}).
 */
const MEMBER_PREFIX = `${EXPRESSION_PREFIX}x.`;

/**
 * The codes of the errors of the parser of TypeScript for an expression it recovers by dropping it: "Expression
 * expected." (`a + `) and "Argument expression expected." (`row(, item)`).
 */
const MISSING_EXPRESSION_CODES: ReadonlySet<number> = new Set([1109, 1135]);

/**
 * A line break of a literal, which the strings of a tagged template cannot hold (see {@link isAllowedNode}): the code
 * generated is split into lines on it. `U+2028` and `U+2029` are copied as they are.
 */
const LINE_BREAK = /[\r\n]/;

/**
 * The operators that cannot share an operand with `??` without parentheses: `a ?? b || c` is a syntax error.
 */
const LOGICAL_OPERATORS: ReadonlySet<SyntaxKind> = new Set([SyntaxKind.BarBarToken, SyntaxKind.AmpersandAmpersandToken]);

/**
 * How many nodes of an expression can be nested into one another (`a.b.c`, `f(g(x))`, `a + b + c` nest two each).
 *
 * N.B. Every stage of the compiler, and the editor, walks the nodes of an expression recursively: an expression nesting
 * thousands of them exhausted the stack with a `RangeError` pointing nowhere, in the generators too, once the parser
 * accepted it. The stages read 400 levels inside the deepest nodes of a template (`MAX_DEPTH`): do not remove the
 * limit, nor raise it past what they read without exhausting the stack.
 */
const MAX_EXPRESSION_DEPTH = 256;

/**
 * The error of an expression nesting more than {@link MAX_EXPRESSION_DEPTH} nodes into one another.
 */
const TOO_DEEP_MESSAGE = `The expression nests more than ${MAX_EXPRESSION_DEPTH} operations, calls, accesses or groups into one another: split it with @let, or move it into a member of the component`;

/**
 * How many nodes enclose the one {@link visitNode} visits, from the expression validated.
 */
let visitDepth = 0;

/**
 * The property of the source file of an expression holding the offset to add to a position in it to get its offset in the
 * template, for the expressions validated together with their offset (see {@link validateExpression}).
 *
 * N.B. A registered symbol on the node, not a `WeakMap` of this module: the compiler of the language server and the one an
 * extension of the project imports are two copies, and the extension asks its own for the spans of the nodes of the other.
 */
const TEMPLATE_OFFSET = Symbol.for('xaendar.templateOffset');

/**
 * The source file of an expression, with its offset in the template when it is known.
 */
type ExpressionFile = SourceFile & { [TEMPLATE_OFFSET]?: number };

/**
 * The scanner reading what follows an expression (see {@link validateExpression}) and the head of a handler (see
 * {@link readHandlerHead}), passing over whitespace and comments, given the text of each one in turn.
 *
 * N.B. Deliberate, for speed: one scanner for every expression, its text replaced, released once read. Creating one
 * per expression cost about a tenth of the validation. Do not create it in {@link validateExpression}.
 */
const SCANNER = createScanner(ScriptTarget.ESNext, true, LanguageVariant.Standard);

/**
 * The tokens ending the head of a handler: its first member, key or non-null assertion, the template it tags, or the
 * end of the handler.
 */
const HEAD_ENDS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.DotToken,
  SyntaxKind.QuestionDotToken,
  SyntaxKind.OpenBracketToken,
  SyntaxKind.ExclamationToken,
  SyntaxKind.NoSubstitutionTemplateLiteral,
  SyntaxKind.TemplateHead,
  SyntaxKind.EndOfFileToken
]);

/**
 * Validates that a string contains a single expression belonging to the
 * permitted subset of JavaScript supported inside Xaendar template expressions.
 *
 * ## Permitted constructs
 *
 * - **Literals** — strings, numbers, bigints, booleans, `null`, `undefined`
 * - **Identifiers** — resolved at runtime against the active scope chain
 * - **Member access** — `user.name`, `user.address.city`, `items[0]`
 * - **Call expressions** — `user.getFullName()`, `user.hasRole('admin')`
 * - **Binary expressions** — arithmetic (`+`, `-`, `*`, `/`, `%`, `**`),
 *   comparison (`===`, `!==`, `<`, `>`, `<=`, `>=`),
 *   logical (`&&`, `||`, `??`),
 *   bitwise (`&`, `|`, `^`, `<<`, `>>`, `>>>`)
 * - **Unary expressions** — `!`, `~`, `+`, `-`, `typeof`, `void`
 * - **Conditional (ternary)** — `isAdmin ? 'yes' : 'no'`
 * - **Parenthesised expressions** — `(user.age > 18)`
 * - **Template literals** — `` `Hello ${user.name}` ``
 * - **Array literals** — `[1, 2, 3]`, `[...items]`
 * - **Object literals** — `{ key: value }`, `{ ...defaults, name }`
 * - **Spread** — `foo(...args)`, `[...items]`, `{ ...obj }`
 * - **`typeof` / `instanceof`** — `typeof user.role`, `user instanceof AdminUser`
 * - **Casts of the arguments of a call** — `format(value as Date)`: the type is not validated, TypeScript checks it
 *
 * ## Prohibited constructs
 *
 * - Assignments (`=`, `+=`, `&&=`, etc.)
 * - `await` and `yield`
 * - `new` expressions
 * - Function and arrow function expressions
 * - Tagged template expressions
 * - Casts (`as`) of anything but an argument of a call: the one closing a whole interpolation or parameter of an event
 *   handler is read by the lexer, and is not part of the expression
 *
 * ## Scope resolution
 *
 * This function performs **syntactic** validation only. Identifier resolution
 * (scope chain walk → `ctx.` prefix injection) is the responsibility of the
 * caller and must be performed on the returned `node` after this function
 * returns without throwing.
 *
 * ## Template positions
 *
 * When `templateOffset` is given, the offset of the expression in the template is recorded, so that
 * {@link getTemplateSpan} can tell where any node of the expression is in the template, and an error
 * carries the span of the offending part of the expression as its `cause`.
 *
 * @param source - The raw expression string extracted from the template.
 * @param templateOffset - The offset of `source` in the template, if known.
 * @returns A {@link ExpressionValidationResult} containing the parsed AST node.
 * @throws An `Error` describing the first disallowed construct found, or an expression nesting more than
 *   {@link MAX_EXPRESSION_DEPTH} nodes.
 *
 * @example
 * const { node } = validateExpression('user.hasRole("admin") && isVerified');
 *
 * @example
 * validateExpression('await user.load()');
 * // throws "'await' is not allowed inside template expressions."
 */
export function validateExpression(source: string, templateOffset?: number): ExpressionValidationResult {
  return validateCode(EXPRESSION_PREFIX, source, templateOffset);
}

/**
 * Validates a text of the template as an expression (see {@link validateExpression}), read after the code making it
 * parse as what it is: an expression, or the members read on a receiver the template does not write.
 *
 * @param prefix - The code before the text: {@link EXPRESSION_PREFIX} or {@link MEMBER_PREFIX}.
 * @param source - The text of the template, the only one the errors quote.
 * @param templateOffset - The offset of `source` in the template, if known.
 * @returns A {@link ExpressionValidationResult} containing the parsed AST node, the receiver of the prefix included.
 * @throws An `Error` describing the first disallowed construct found, carrying its span in the template as `cause`
 *   when known: one starting before the text for a node starting with the receiver.
 */
function validateCode(prefix: string, source: string, templateOffset?: number): ExpressionValidationResult {
  const sourceFile = parseTemplateCode(prefix, source, '', templateOffset);
  const statement = sourceFile.statements[0] as VariableStatement;
  const expression = statement.declarationList.declarations[0].initializer!;
  // Nothing but whitespace and comments: the parser gives a missing identifier, which would be written as nothing
  if (isIdentifier(expression) && !expression.text) {
    throw new Error('Expected an expression.', { cause: toTemplateSpan(sourceFile, prefix.length, sourceFile.text.length) });
  }

  // The parser recovers a missing expression by dropping it: `row(, item)` would pass `item` as the first argument
  const { parseDiagnostics } = sourceFile as unknown as { parseDiagnostics: readonly Diagnostic[] };
  const missing = parseDiagnostics.find(diagnostic => MISSING_EXPRESSION_CODES.has(diagnostic.code));
  if (missing) {
    throw new Error(`'${source.trim()}' misses an expression.`, { cause: toTemplateSpan(sourceFile, missing.start!, missing.start! + missing.length!) });
  }

  /*
    The parser stops at the end of the first expression: anything following it but whitespace and comments
    means the source holds more than one expression (e.g. `a b`, `a; b`, `a, b`, the latter parsed as a second declaration).
  */
  SCANNER.setText(sourceFile.text, expression.end);
  const trailing = SCANNER.scan();
  SCANNER.setText(undefined);
  if (trailing !== SyntaxKind.EndOfFileToken) {
    const rest = slice(sourceFile.text, expression.end);
    // As written: an expression starting with the receiver of the prefix is quoted from the text on
    const written = slice(sourceFile.text, Math.max(expression.getStart(sourceFile), prefix.length), expression.end);
    throw new Error(`'${source.trim()}' must be a single expression, got '${rest.trim()}' after '${written}'.`, {
      cause: toTemplateSpan(sourceFile, expression.end + rest.length - rest.trimStart().length, sourceFile.text.trimEnd().length)
    });
  }

  /*
    Any other error the parser recovers from would be written as it is, which the browser cannot run: `a ? b`, `a.`,
    `foo(a b)`, `a[]`, `08`
  */
  const [invalid] = parseDiagnostics;
  if (invalid) {
    throw new Error(`'${source.trim()}' is not a valid expression: ${flattenDiagnosticMessageText(invalid.messageText, ' ')}`, { cause: toTemplateSpan(sourceFile, invalid.start!, invalid.start! + invalid.length!) });
  }

  // Reset: an expression rejected by visitNode leaves the depth it reached
  visitDepth = 0;
  visitNode(expression);

  return {
    node: expression,
  };
}

/**
 * Validates the handler of an event (`select`, `handlers[kind]`, `delete`): an expression of the permitted subset, a
 * name a reserved word reads (a method named `delete`) as a member, which the generators write after its receiver.
 *
 * @param handler - The handler, as written before the `(` of its call.
 * @param templateOffset - The offset of the handler in the template.
 * @throws An `Error` describing what is not permitted, carrying its span in the template as `cause`.
 */
export function validateHandler(handler: string, templateOffset: number): void {
  // `super` alone (`super(1)`, `super?.save()`) does not parse as an expression, an error not telling why
  const head = readHandlerHead(handler);
  if (head && toKeywordKind(head.name) === SyntaxKind.SuperKeyword) {
    throw new Error(describeKeyword('super'), { cause: { start: templateOffset + head.start, end: templateOffset + head.end } });
  }

  if (!parseReservedHandler(handler, templateOffset)) {
    validateExpression(handler, templateOffset);
  }
}

/**
 * Parses the handler of an event headed by a reserved word (`delete`, `delete[kind]`), a method of the component no
 * variable of the template can be named after, into the expression the generators resolve: validated as the name of a
 * property, which a reserved word can be, and read on `this`, its keys resolved as in any expression
 * (`this.delete[this.kind]`). As an expression it would be read as an operator.
 *
 * @param handler - The handler, as written before the `(` of its call.
 * @param templateOffset - The offset of the handler in the template, if known.
 * @returns The expression `this.<handler>`, `undefined` for a handler headed otherwise, `this` included: `this` is
 *   rejected as in any expression (read as a member, `this.save` became `this.this.save`).
 * @throws An `Error` describing what is not permitted, carrying its span in the template as `cause`.
 */
export function parseReservedHandler(handler: string, templateOffset?: number): Expression | undefined {
  const keyword = handlerKeyword(handler);
  if (keyword === undefined || keyword === SyntaxKind.ThisKeyword || keyword < SyntaxKind.FirstReservedWord || keyword > SyntaxKind.LastReservedWord) {
    return undefined;
  }

  try {
    validateCode(MEMBER_PREFIX, handler, templateOffset);
  } catch (error) {
    // The receiver is not written: the error of what starts with it starts with the handler, and the one of the
    // receiver alone (the node nested deepest of a handler nesting too deep) is the one of the head read on it
    const span = (error as Error).cause as Span | undefined;
    if (span) {
      if (span.end <= templateOffset!) {
        const head = readHandlerHead(handler)!;
        span.start = templateOffset! + head.start;
        span.end = templateOffset! + head.end;
      } else {
        span.start = Math.max(span.start, templateOffset!);
      }
    }

    throw error;
  }

  const sourceFile = parseTemplateCode(EXPRESSION_PREFIX, `this.${handler}`, '', templateOffset === undefined ? undefined : templateOffset - 'this.'.length);
  return (sourceFile.statements[0] as VariableStatement).declarationList.declarations[0].initializer!;
}

/**
 * Reads the head of the handler of an event: the name it starts with, which it is called on, ended by its first member,
 * key or non-null assertion, by the template it tags or by its end (`dialog` of `dialog!.showModal`, `delete` of
 * `delete!.run`), read as the scanner of TypeScript reads it, without the comments and the whitespace around it
 * (`item /* row *\/ .select`, the signal of a two-way binding written on several lines).
 *
 * A handler starting otherwise has no head, and is an expression as any other: an operator before its name (`!save`),
 * a literal (`'a'.at`), a name followed by an operator (`a+b`).
 *
 * @param handler - The handler, as written before the `(` of its call.
 * @returns The head of the handler, `undefined` when it does not start with a name it is called on.
 */
export function readHandlerHead(handler: string): HandlerHead | undefined {
  SCANNER.setText(handler);
  const kind = SCANNER.scan();
  const head = kind === SyntaxKind.Identifier || (kind >= SyntaxKind.FirstKeyword && kind <= SyntaxKind.LastKeyword)
    ? { name: SCANNER.getTokenValue(), start: SCANNER.getTokenStart(), end: SCANNER.getTokenEnd() }
    : undefined;
  const ended = !!head && HEAD_ENDS.has(SCANNER.scan());
  SCANNER.setText(undefined);
  return ended ? head : undefined;
}

/**
 * Tells the keyword a name is, if any.
 *
 * @param name - The name.
 * @returns The kind of the keyword, `undefined` for a name that is none.
 */
function toKeywordKind(name: string): SyntaxKind | undefined {
  return identifierToKeywordKind(factory.createIdentifier(name));
}

/**
 * Tells the keyword heading the handler of an event, if any (see {@link readHandlerHead}: `delete!()`, `delete!.run()`).
 *
 * @param handler - The handler, as written before the `(` of its call.
 * @returns The kind of the keyword, `undefined` for a handler headed by a name, or by none.
 */
function handlerKeyword(handler: string): SyntaxKind | undefined {
  const head = readHandlerHead(handler);
  return head && toKeywordKind(head.name);
}

/**
 * Describes the error of `this` or `super` in a template.
 *
 * @param keyword - The keyword.
 * @returns The message.
 */
function describeKeyword(keyword: 'this' | 'super'): string {
  return `'${keyword}' is not written in templates, which read the members of the component by their name, e.g. { label } or (click)="save()".`;
}

/**
 * Parses with the parser of TypeScript the code holding a text of the template (an expression, the type of a cast, the
 * parameters of a template), setting the parents of its nodes. Given the offset of the text in the template, its nodes
 * are mapped onto it (see {@link getTemplateSpan}).
 *
 * @param prefix - The code before the text, making it parse as what it is (`const x = `).
 * @param text - The text of the template.
 * @param suffix - The code after the text.
 * @param templateOffset - The offset of the text in the template.
 * @returns The source file of the code.
 * @throws The error of an expression nesting too deep when the parser exhausts the stack on a text long enough to nest
 *   more than {@link MAX_EXPRESSION_DEPTH} nodes (the parser of TypeScript and `setParents` recurse); every node nested
 *   holds a character of the text at least, so a shorter text is not what exhausted it, and its `RangeError` is thrown.
 */
export function parseTemplateCode(prefix: string, text: string, suffix: string, templateOffset?: number): SourceFile {
  /*
    N.B. Deliberate, for speed: the parents are set by setParents, not by the `setParentNodes` option of TypeScript,
    which cost a third of the parse of an expression. Do not pass `true` for it
  */
  try {
    const sourceFile: ExpressionFile = createSourceFile('template.ts', `${prefix}${text}${suffix}`, ScriptTarget.ESNext, false);
    setParents(sourceFile);
    if (templateOffset !== undefined) {
      sourceFile[TEMPLATE_OFFSET] = templateOffset - prefix.length;
    }

    return sourceFile;
  } catch (error) {
    if (!(error instanceof RangeError) || text.length <= MAX_EXPRESSION_DEPTH) {
      throw error;
    }
  }

  throw new Error(TOO_DEEP_MESSAGE, { cause: templateOffset === undefined ? undefined : { start: templateOffset, end: templateOffset + text.length } });
}

/**
 * Checks that no node of a tree parsed by {@link parseTemplateCode} is nested deeper than {@link MAX_EXPRESSION_DEPTH},
 * as for an expression: the stages after the parser walk the types a template writes recursively too.
 *
 * @param node - The root of the tree.
 * @param start - The offset of the template the text starts at, which the error points at for a node starting before
 *   it, in the code around the text (the value of `x as A as B`, whose casts start with it).
 * @throws An `Error` carrying the span in the template of the first node nested too deep as `cause`, when known: the
 *   whole tree, from the text on, when that node is in the code around the text (the `x` of `x as A as B`, nested in
 *   every cast).
 */
export function assertNestingDepth(node: Node, start: number): void {
  visitDepth = 0;
  const nested = findNestedTooDeep(node);
  if (nested) {
    const nestedSpan = getTemplateSpan(nested);
    const span = nestedSpan && nestedSpan.end <= start ? getTemplateSpan(node) : nestedSpan;
    throw new Error(TOO_DEEP_MESSAGE, { cause: span && { start: Math.max(span.start, start), end: span.end } });
  }
}

/**
 * Finds the first node of a tree nested deeper than {@link MAX_EXPRESSION_DEPTH}, counting from the depth the tree is
 * at, as {@link visitNode} does without checking what the nodes are.
 *
 * @param node - The root of the tree.
 * @returns The first node nested too deep, `undefined` if none.
 */
function findNestedTooDeep(node: Node): Node | undefined {
  if (visitDepth === MAX_EXPRESSION_DEPTH) {
    return node;
  }

  visitDepth++;
  const nested = forEachChild(node, findNestedTooDeep);
  visitDepth--;
  return nested;
}

/**
 * Sets the parent of every node of a tree, as the `setParentNodes` option of `createSourceFile` does, but walking the
 * tree with `forEachChild` alone.
 *
 * @param node - The root of the tree.
 */
function setParents(node: Node): void {
  forEachChild(node, child => {
    (child as unknown as { parent: Node }).parent = node;
    setParents(child);
  });
}

/**
 * Returns the span in the template of a node of an expression validated together with its offset (see {@link validateExpression}).
 *
 * @param node - A node of the expression: the expression itself, or any of its descendants.
 * @returns The span of the node in the template, or `undefined` if the offset of the expression is not known.
 */
export function getTemplateSpan(node: Node): Span | undefined {
  const sourceFile = node.getSourceFile();
  return toTemplateSpan(sourceFile, node.getStart(sourceFile), node.getEnd());
}

/**
 * Converts a range of the source file of an expression into a span of the template.
 *
 * @param sourceFile - The source file of the expression.
 * @param start - The start of the range in the source file.
 * @param end - The end of the range in the source file.
 * @returns The span in the template, or `undefined` if the offset of the expression is not known.
 */
function toTemplateSpan({ [TEMPLATE_OFFSET]: offset }: ExpressionFile, start: number, end: number): Span | undefined {
  return offset === undefined ? undefined : { start: offset + start, end: offset + end };
}

/**
 * Recursively visits an AST node, throwing as soon as a node kind outside
 * the permitted expression subset is found, or a node nested deeper than {@link MAX_EXPRESSION_DEPTH}.
 *
 * @param node - The AST node to inspect.
 * @throws An `Error` describing the disallowed node, carrying its span in the template as `cause` when known.
 */
function visitNode(node: Node): void {
  if (!isAllowedNode(node)) {
    throw new Error(buildDisallowedMessage(node), { cause: getTemplateSpan(node) });
  }

  if (visitDepth === MAX_EXPRESSION_DEPTH) {
    throw new Error(TOO_DEEP_MESSAGE, { cause: getTemplateSpan(node) });
  }

  visitDepth++;
  // The type of a cast is not visited, TypeScript checks it: only its depth counts
  forEachExpressionChild(node, visitNode);
  const nested = isAsExpression(node) ? findNestedTooDeep(node.type) : undefined;
  if (nested) {
    throw new Error(TOO_DEEP_MESSAGE, { cause: getTemplateSpan(nested) });
  }

  visitDepth--;
}

/**
 * Returns `true` if the given AST node kind is permitted inside a
 * Xaendar template expression.
 *
 * Assignment operators (`=`, `+=`, ...) are rejected because their operator
 * tokens, visited as children of a `BinaryExpression`, are not in the allowed set.
 */
function isAllowedNode(node: Node): boolean {
  switch (node.kind) {
    // Covers arithmetic, comparison, logical, bitwise, nullish coalescing and instanceof; assignment operators are
    // rejected as their tokens are visited. `??` cannot share an operand with `||` or `&&` without parentheses
    case SyntaxKind.BinaryExpression: {
      const { operatorToken: { kind }, left, right } = node as BinaryExpression;
      const mixed = kind === SyntaxKind.QuestionQuestionToken ? isLogicalExpression : LOGICAL_OPERATORS.has(kind) ? isNullishExpression : undefined;
      return !mixed || (!mixed(left) && !mixed(right));
    }

    // !isAdmin, ~flags, +n, -n: not `++` or `--`, which assign
    case SyntaxKind.PrefixUnaryExpression:
    case SyntaxKind.PostfixUnaryExpression: {
      const { operator } = node as PrefixUnaryExpression | PostfixUnaryExpression;
      return operator !== SyntaxKind.PlusPlusToken && operator !== SyntaxKind.MinusMinusToken;
    }

    /*
      An optional chain cannot tag a template literal: `a?.b`x`` and `a?.`x`` are syntax errors. The strings of a tagged
      template are written on one line: the generated code is indented line by line, and the line breaks its tag reads as
      written cannot be written otherwise (an untagged literal is written on one line by the generators, with the same
      value). Its substitutions are code, which may go on several lines
    */
    case SyntaxKind.TaggedTemplateExpression: {
      const tagged = node as TaggedTemplateExpression;
      return !hasOptionalTag(tagged) && !stringsHoldLineBreak(tagged.template);
    }

    // { key: value }, { ...defaults, name }: the prototype set twice is a syntax error
    case SyntaxKind.ObjectLiteralExpression:
      return (node as ObjectLiteralExpression).properties.filter(setsPrototype).length < 2;

    // key: value, name: TypeScript reads there what only the member of a type has too (`key?: value`, `in key: value`)
    case SyntaxKind.PropertyAssignment:
    case SyntaxKind.ShorthandPropertyAssignment: {
      const { name, initializer } = node as PropertyAssignment | ShorthandPropertyAssignment & { initializer?: undefined };
      return !forEachChild(node, child => child !== name && child !== initializer);
    }

    // ---- Literals ----
    case SyntaxKind.StringLiteral:
    case SyntaxKind.NumericLiteral:
    case SyntaxKind.BigIntLiteral:
    case SyntaxKind.TrueKeyword:
    case SyntaxKind.FalseKeyword:
    case SyntaxKind.NullKeyword:
    case SyntaxKind.UndefinedKeyword:

    // ---- Identifiers ----
    case SyntaxKind.Identifier:

    // ---- Member access ----
    // user.name
    case SyntaxKind.PropertyAccessExpression:
    // user['name'], items[0]
    case SyntaxKind.ElementAccessExpression:

    // ---- Call expressions ----
    // user.getFullName(), user.hasRole('admin')
    case SyntaxKind.CallExpression:

    // ---- Operator tokens — visited as children of BinaryExpression ----
    // Comparison
    case SyntaxKind.EqualsEqualsToken:             // ==
    case SyntaxKind.EqualsEqualsEqualsToken:       // ===
    case SyntaxKind.ExclamationEqualsToken:        // !=
    case SyntaxKind.ExclamationEqualsEqualsToken:  // !==
    case SyntaxKind.LessThanToken:                 // 
    case SyntaxKind.LessThanEqualsToken:           // <=
    case SyntaxKind.GreaterThanToken:              // >
    case SyntaxKind.GreaterThanEqualsToken:        // >=

    // Arithmetic
    case SyntaxKind.PlusToken:                     // +
    case SyntaxKind.MinusToken:                    // -
    case SyntaxKind.AsteriskToken:                 // *
    case SyntaxKind.SlashToken:                    // /
    case SyntaxKind.PercentToken:                  // %
    case SyntaxKind.AsteriskAsteriskToken:         // **

    // Logical
    case SyntaxKind.AmpersandAmpersandToken:       // &&
    case SyntaxKind.BarBarToken:                   // ||
    case SyntaxKind.QuestionQuestionToken:         // ??
    case SyntaxKind.QuestionDotToken:              // ?.
    case SyntaxKind.QuestionToken:                 // ?
    case SyntaxKind.ColonToken:                    // :

    // Bitwise
    case SyntaxKind.AmpersandToken:                // &
    case SyntaxKind.BarToken:                      // |
    case SyntaxKind.CaretToken:                    // ^
    case SyntaxKind.LessThanLessThanToken:         // 
    case SyntaxKind.GreaterThanGreaterThanToken:   // >>
    case SyntaxKind.GreaterThanGreaterThanGreaterThanToken: // >>>
    
    // instanceof / in
    case SyntaxKind.InstanceOfKeyword:             // instanceof
    case SyntaxKind.InKeyword:                     // in

    // ---- Unary expressions ----
    // typeof x, void 0; the other ones are checked above
    // typeof is represented as a dedicated node kind in some TS versions
    case SyntaxKind.TypeOfExpression:
    case SyntaxKind.VoidExpression:

    // ---- Conditional (ternary) ----
    // isAdmin ? 'yes' : 'no'
    case SyntaxKind.ConditionalExpression:

    // ---- Parenthesised expressions ----
    case SyntaxKind.ParenthesizedExpression:

    // ---- Template literals ----
    // `Hello ${user.name}`
    case SyntaxKind.TemplateExpression:
    case SyntaxKind.NoSubstitutionTemplateLiteral:
    case SyntaxKind.TemplateHead:
    case SyntaxKind.TemplateMiddle:
    case SyntaxKind.TemplateTail:
    case SyntaxKind.TemplateSpan:

    // ---- Arrays ----
    // [1, 2, 3], [...items]
    case SyntaxKind.ArrayLiteralExpression:

    // ---- Objects ----
    // { ...obj } inside an object literal, checked above with its other members
    case SyntaxKind.SpreadAssignment:

    // ---- Spread ----
    // foo(...args), [...items]
    case SyntaxKind.SpreadElement:

    // ---- Internal structural nodes ----
    // Visited during recursion but carry no semantic meaning of their own.
    case SyntaxKind.SyntaxList:

    case SyntaxKind.NonNullExpression:
      return true;

    // ---- Casts of the arguments of a call ----
    // format(value as Date), format(value as unknown as Date): the cast a cast applies to is checked with it
    case SyntaxKind.AsExpression:
      return isAsExpression(node.parent) || (isCallExpression(node.parent) && node.parent.arguments.some(argument => argument === node));

    // ---- Disallowed by default ----
    default:
      return false;
  }
}

/**
 * Tells whether a node is an expression of `||` or `&&`, which `??` cannot take as an operand without parentheses.
 *
 * @param node - The operand.
 * @returns `true` for an expression of `||` or `&&`.
 */
function isLogicalExpression(node: Node): boolean {
  return isBinaryExpression(node) && LOGICAL_OPERATORS.has(node.operatorToken.kind);
}

/**
 * Tells whether a node is an expression of `??`, which `||` and `&&` cannot take as an operand without parentheses.
 *
 * @param node - The operand.
 * @returns `true` for an expression of `??`.
 */
function isNullishExpression(node: Node): boolean {
  return isBinaryExpression(node) && node.operatorToken.kind === SyntaxKind.QuestionQuestionToken;
}

/**
 * Tells whether a template literal is tagged by an optional chain: the tag is one (`a?.b`), also followed by a `!`, which
 * the generated code leaves out, or the literal is written after a `?.` of its own (`` a?.`text` ``).
 *
 * @param node - The tagged template.
 * @returns `true` when the tag is optional.
 */
function hasOptionalTag(node: TaggedTemplateExpression): boolean {
  let tag: Expression = node.tag;
  while (isNonNullExpression(tag)) {
    tag = tag.expression;
  }

  return isOptionalChain(tag) || !!forEachChild(node, ({ kind }) => kind === SyntaxKind.QuestionDotToken);
}

/**
 * Tells whether a member of an object literal sets its prototype, as `__proto__: value` does whether the name is quoted or
 * not. So does `{ __proto__ }`, which the generated code writes with its value (`__proto__: this.__proto__`).
 *
 * @param member - The member.
 * @returns `true` when it sets the prototype.
 */
function setsPrototype({ name }: ObjectLiteralElementLike): boolean {
  return !!name && (isIdentifier(name) || isStringLiteral(name)) && name.text === '__proto__';
}

/**
 * Tells whether the strings of a template literal hold a line break, the substitutions left out (see
 * {@link isAllowedNode}).
 *
 * @param template - The template literal of a tagged template.
 * @returns `true` when one of its strings holds a line break.
 */
function stringsHoldLineBreak(template: TemplateLiteral): boolean {
  if (isNoSubstitutionTemplateLiteral(template)) {
    return LINE_BREAK.test(template.getText());
  }

  return LINE_BREAK.test(template.head.getText()) || template.templateSpans.some(span => LINE_BREAK.test(span.literal.getText()));
}

/**
 * Builds a human-readable diagnostic message for a node that is not permitted
 * inside a Xaendar template expression.
 *
 * Provides specific messages for the most common mistakes (`await`, `yield`,
 * `new`, functions) and falls back to a generic message for anything else.
 */
function buildDisallowedMessage(node: Node): string {
  switch (node.kind) {
    case SyntaxKind.AwaitExpression:
      return "'await' is not allowed inside template expressions.";

    case SyntaxKind.YieldExpression:
      return "'yield' is not allowed inside template expressions.";

    case SyntaxKind.NewExpression:
      return "'new' is not allowed inside template expressions.";

    case SyntaxKind.ArrowFunction:
    case SyntaxKind.FunctionExpression:
      return 'Function expressions are not allowed inside template expressions.';

    case SyntaxKind.BinaryExpression:
      return "'??' cannot share an operand with '||' or '&&' without parentheses, e.g. (a ?? b) || c.";

    case SyntaxKind.PrefixUnaryExpression:
    case SyntaxKind.PostfixUnaryExpression:
      return "'++' and '--' are not allowed inside template expressions: they assign.";

    case SyntaxKind.TaggedTemplateExpression:
      return hasOptionalTag(node as TaggedTemplateExpression)
        ? 'An optional chain cannot tag a template literal, e.g. a?.b`text`.'
        : "A tagged template literal is written on one line in templates: the code generated from the template, indented line by line, cannot keep the line breaks its tag reads as written. Write them as \\n, or as ${'\\n'} where the tag reads the raw strings (String.raw).";

    case SyntaxKind.ObjectLiteralExpression:
      return "An object literal can set '__proto__' only once.";

    case SyntaxKind.PropertyAssignment:
    case SyntaxKind.ShorthandPropertyAssignment:
      return "A member of an object literal is its name and its value, or its name alone: '?' and the modifiers are for the types.";

    case SyntaxKind.ThisKeyword:
    case SyntaxKind.SuperKeyword:
      return describeKeyword(node.kind === SyntaxKind.ThisKeyword ? 'this' : 'super');

    case SyntaxKind.AsExpression:
      return "A cast with 'as' only closes a whole interpolation or an argument of a call, e.g. { value() as string }, { format(value() as Date) } or (click)=\"select($event as MouseEvent)\".";

    default:
      return `'${SyntaxKind[node.kind]}' is not allowed inside template expressions.`;
  }
}